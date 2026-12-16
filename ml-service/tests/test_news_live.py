"""Live news: provider parsing and limits, company matching, duplicates, storage and the door to FinBERT.
No network and no real database: replies are hand-made in the provider's documented shape."""
import io
import json
import urllib.error
from datetime import datetime, timedelta, timezone

import mongomock
import pandas as pd
import pytest

from src.news import impact, live, matching, sentiment, store
from src.news.providers import marketaux
from src.news.providers.base import Article, NotConfigured, Page, ProviderError, QuotaExhausted
from src.news.usage import Usage

NOW = datetime.now(timezone.utc).replace(microsecond=0)


def art(title, url="https://a.com/1", hours=1.0, **kw):
    kw = {"provider": "marketaux", "provider_id": "id", "domain": "a.com", "timestamp_kind": "published", **kw}
    return Article(title=title, url=url, published_at=NOW - timedelta(hours=hours), **kw)


def rel(title, **kw):
    return {x["symbol"]: x["relation"] for x in matching.match(art(title, **kw))}


# ---------------------------------------------------------------- matching
@pytest.mark.parametrize("title, expected", [
    ("HDFC Bank holds flat after early gains fade", {"HDFCBANK": "about"}),
    ("Infosys, TCS shares slide after US visa news", {"INFY": "about", "TCS": "about"}),
    ("Reliance shares hit record high", {"RELIANCE": "about"}),
    ("Infosys shares fall 3%, drag Nifty lower", {"INFY": "about"}),
    ("India's reliance on crude imports rises to 88% of demand", {}),
    ("Reliance Power shares jump 5%", {}),
    ("Stocks to Watch: L&T, Happiest Minds, UltraTech", {"LT": "mentioned", "ULTRACEMCO": "mentioned"}),
    ("Sensex jumps 765 points; HDFC Bank leads", {"HDFCBANK": "mentioned"}),
    ("Infosys, TCS, Wipro and Tech Mahindra results this week", {"INFY": "mentioned", "TCS": "mentioned", "WIPRO": "mentioned", "TECHM": "mentioned"}),
    ("GST 2.0 Explained: Only 5% and 18% Slabs Now", {}),
])
def test_about_or_only_mentioned(title, expected):
    assert rel(title) == expected


def test_text_only_mention_keeps_evidence_and_tags_never_link():
    a = art("Stock ends flat amid profit-taking", description="On the Sensex, Trent and Infosys shares were among the laggards.",
            provider_tags=[{"symbol": "INFY.NS"}, {"symbol": "TCS.NS"}, {"symbol": "AXISBANK-BL.NS"}])
    links = {x["symbol"]: x for x in matching.match(a)}
    assert links["INFY"]["relation"] == "mentioned" and links["INFY"]["matchedIn"] == "description" and "Infosys" in links["INFY"]["evidence"]
    assert "TCS" not in links and "AXISBANK" not in links
    assert matching.unverified_tags(a, list(links.values())) == ["AXISBANK", "TCS"]


# ---------------------------------------------------------------- duplicates and storage
def test_canonical_url_and_same_story():
    assert store.canonical_url("https://www.x.com/a/?utm_source=t&id=2") == store.canonical_url("http://x.com/a?id=2")
    assert store.canonical_url("https://x.com/a?id=1") != store.canonical_url("https://x.com/a?id=2")
    k = store.title_key
    assert store.same_story(k("Infosys wins a large deal from a US bank client"), k("Infosys wins large deal from a US bank client"))
    assert not store.same_story(k("TCS Q1 profit rises 5% on strong deal wins"), k("TCS Q1 profit rises 8% on strong deal wins"))


def test_duplicates_across_providers_merge_and_prefer_the_publisher_time():
    db = mongomock.MongoClient(tz_aware=True).db
    first = art("Infosys wins a big order from Europe", "https://b.com/x", 3, provider="gdelt", timestamp_kind="first_seen")
    s1 = store.ingest(db, [first], "live")
    s2 = store.ingest(db, [art("Infosys wins a big order from Europe", "https://a.com/y", 2)], "live")
    assert (s1["new"], s2["new"], s2["duplicates"]) == (1, 0, 1)
    item, link = db.newsitems.find_one(), db.newsarticles.find_one()
    assert len(item["sightings"]) == 2 and item["url"] == "https://a.com/y" and item["timestampKind"] == "published"
    assert link["providers"] == ["gdelt", "marketaux"] and link["seenAt"] == NOW - timedelta(hours=2)
    assert db.newsarticles.count_documents({}) == 1
    assert store.ingest(db, [art("Infosys wins a big order from Europe", "https://a.com/y", 2)], "live")["duplicates"] == 1
    assert len(db.newsitems.find_one()["sightings"]) == 2  # seen again, not counted again


def test_same_headline_days_later_is_a_new_story():
    db = mongomock.MongoClient(tz_aware=True).db
    s = store.ingest(db, [art("Infosys share price today", "https://a.com/1", 1), art("Infosys share price today", "https://a.com/2", 100)], "live")
    assert s["new"] == 2


# ---------------------------------------------------------------- only verified news reaches FinBERT and Module 7
def test_only_about_links_are_exported(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "PROCESSED", tmp_path)
    db = mongomock.MongoClient(tz_aware=True).db
    store.ingest(db, [art("Infosys wins order"), art("Stocks to watch: TCS, Wipro", "https://a.com/2")], "live")
    assert db.newsarticles.count_documents({}) == 3 and store.export_about(db) == 1
    df = pd.read_parquet(tmp_path / "articles.parquet")
    assert df["symbol"].tolist() == ["INFY"] and df["relation"].tolist() == ["about"]


def test_finbert_and_module7_refuse_unverified_links(tmp_path, monkeypatch):
    news = tmp_path / "data" / "processed" / "news"
    news.mkdir(parents=True)
    row = {"symbol": "TCS", "title": "Stocks to watch: TCS", "seenAt": pd.Timestamp(NOW), "relation": "mentioned", "matchedName": "TCS", "articleId": "1"}
    for f in ("articles", "articles_scored"):
        pd.DataFrame([row]).to_parquet(news / f"{f}.parquet")
    monkeypatch.setattr(sentiment, "SERVICE_ROOT", tmp_path)
    monkeypatch.setattr(impact, "NEWS", news)
    with pytest.raises(ValueError, match="not verified"):
        sentiment.score(False)
    with pytest.raises(ValueError, match="only verified"):
        impact.load_articles()


def test_scoring_is_incremental(tmp_path, monkeypatch):
    news = tmp_path / "data" / "processed" / "news"
    news.mkdir(parents=True)
    (tmp_path / "art" / "news_sentiment").mkdir(parents=True)
    (tmp_path / "art" / "news_sentiment" / "selected.json").write_text(json.dumps({"selected": "vader", "version": "v"}), encoding="utf-8")
    monkeypatch.setattr(sentiment, "SERVICE_ROOT", tmp_path)
    monkeypatch.setattr(sentiment, "artifacts_dir", lambda: tmp_path / "art")
    rows = [{"symbol": "INFY", "title": t, "relation": "about", "matchedName": "Infosys", "articleId": str(i), "seenAt": pd.Timestamp(NOW)}
            for i, t in enumerate(["Infosys profit soars to great record", "Infosys hit by fraud and terrible loss"])]
    pd.DataFrame(rows[:1]).to_parquet(news / "articles.parquet")
    assert sentiment.score(False)["newlyScored"] == 1
    pd.DataFrame(rows).to_parquet(news / "articles.parquet")
    out = sentiment.score(False)
    assert out["newlyScored"] == 1 and out["labels"] == {"positive": 1, "negative": 1}
    assert sentiment.score(False)["newlyScored"] == 0


# ---------------------------------------------------------------- Marketaux client
def reply(n=1, **kw):
    return {"meta": {"found": 50}, "data": [{"uuid": f"u{i}", "title": f"Infosys item number {i}", "url": f"https://a.com/{i}", "source": "a.com",
            "published_at": (NOW - timedelta(hours=i + 1)).isoformat().replace("+00:00", "Z"), "description": "<b>d</b>", "snippet": "s",
            "entities": [{"symbol": "INFY.NS", "highlights": [{"highlight": "<em>Infosys</em> rose[+286 characters]"}]}], **kw} for i in range(n)]}


class Http:
    def __init__(self, *steps):
        self.steps, self.urls, self.waits = list(steps), [], []

    def __call__(self, req, timeout):
        self.urls.append(req.full_url)
        step = self.steps.pop(0)
        if isinstance(step, Exception):
            raise step
        body = io.BytesIO(json.dumps(step[0]).encode())
        body.headers = step[1]
        return body


def provider(tmp_path, http):
    return marketaux.MarketauxProvider("SECRET-TOKEN", tmp_path, sleep=http.waits.append, opener=http,
                                       usage=Usage(mongomock.MongoClient(tz_aware=True).db, "marketaux", 25))


def http_error(code, **headers):
    return urllib.error.HTTPError("u", code, "x", headers, io.BytesIO(b""))


def test_parse_keeps_facts_and_drops_incomplete_items():
    bad = reply()["data"][0]
    p = marketaux.parse({"meta": {"found": 9}, "data": [*reply()["data"], {**bad, "published_at": None}, {**bad, "url": None},
                                                        {**bad, "published_at": "2999-01-01T00:00:00Z"}]})
    a = p.articles[0]
    assert (p.found, len(p.articles), p.skipped) == (9, 1, 3)
    assert a.published_at == NOW - timedelta(hours=1) and a.description == "d" and a.highlights == ["Infosys rose"]


def test_retries_then_succeeds_and_token_is_never_saved_or_logged(tmp_path, caplog):
    caplog.set_level("INFO")
    http = Http(urllib.error.URLError("down"), http_error(429, **{"Retry-After": "7"}), (reply(), {"X-UsageLimit-Remaining": "11"}))
    p = provider(tmp_path, http)
    assert len(p.latest().articles) == 1 and p.remaining() == 11
    assert 5 in http.waits and 7 in http.waits
    assert "SECRET-TOKEN" in http.urls[0]
    assert "SECRET-TOKEN" not in caplog.text + "".join(f.read_text(encoding="utf-8") for f in tmp_path.iterdir())
    assert len(marketaux.saved_articles(tmp_path)) == 1


def test_daily_allowance_stops_without_retrying(tmp_path):
    http = Http(http_error(402))
    p = provider(tmp_path, http)
    with pytest.raises(QuotaExhausted):
        p.latest()
    with pytest.raises(QuotaExhausted):
        p.latest()
    assert len(http.urls) == 1 and p.remaining() == 0


def test_bad_token_is_not_retried_and_missing_token_is_clear(tmp_path, monkeypatch):
    http = Http(http_error(401))
    with pytest.raises(ProviderError, match="401"):
        provider(tmp_path, http).latest()
    assert len(http.urls) == 1
    with pytest.raises(NotConfigured):
        marketaux.MarketauxProvider("", tmp_path)


# ---------------------------------------------------------------- live runs
class Fake:
    name, found = "fake", None

    def __init__(self, pages, error=None):
        self.pages, self.error, self.searched, self.sent = pages, error, [], 0

    def latest(self, page=1, after=None, before=None, purpose="feed"):
        self.sent += 1
        if self.error and page == 2:
            raise self.error
        return Page(self.pages[page - 1] if page <= len(self.pages) else [], self.found)

    def search(self, names, page=1, after=None, before=None):
        self.sent += 1
        self.searched.append(names)
        return Page([], 0)

    def remaining(self):
        return 25


def test_run_is_recorded_and_throttled():
    db = mongomock.MongoClient(tz_aware=True).db
    p = Fake([[art("Infosys wins order"), art("TCS shares rise", "https://a.com/2", 20)]])
    run = live.collect(db, p)
    assert run["status"] == "completed" and run["stored"]["live"]["about"] == 2
    assert live.collect(db, p)["status"] == "skipped" and db.newsruns.count_documents({}) == 1


def test_quota_mid_run_keeps_what_arrived_and_says_so():
    db = mongomock.MongoClient(tz_aware=True).db
    run = live.collect(db, Fake([[art("Infosys wins order")]], QuotaExhausted("used up")))
    assert run["status"] == "quota_exhausted" and not run["caughtUp"] and run["stored"]["live"]["new"] == 1


def test_old_articles_are_marked_historical():
    db = mongomock.MongoClient(tz_aware=True).db
    live.collect(db, Fake([[art("Infosys wins order", hours=24 * 30)]]))
    assert db.newsarticles.find_one()["mode"] == "backfill"


def test_every_company_is_searchable_and_searches_reach_all():
    db = mongomock.MongoClient(tz_aware=True).db
    db.esgmetrics.insert_many([{"symbol": s} for s in sorted(live.NAMES)[:115]])
    syms, p = live.target_symbols(db), Fake([])
    rows = live.search_companies(db, p, syms, lambda: p.sent < 12, lambda page: None)
    assert len(syms) == 115 and {s for r in rows for s in r["symbols"]} == set(syms)
    assert all(live.search_names(s) for s in live.NAMES)


def test_history_check_resumes_and_estimates():
    db = mongomock.MongoClient(tz_aware=True).db
    p = Fake([[]])
    p.found = 100
    assert live.history_check(db, p, 3)["articles"] == 300
    p.latest = lambda **kw: (_ for _ in ()).throw(AssertionError("asked again"))
    out = live.history_check(db, p, 3)
    assert out["checked"] == 3 and out["estimate"]["basic"]["requests"] == 15


def test_changing_provider_needs_no_pipeline_change():
    from src.news.providers import get_provider, gdelt_provider
    assert get_provider("gdelt").name == "gdelt"
    a = gdelt_provider.to_article({"title": "Infosys wins order", "url": "https://a.com/1", "seendate": "20260301T050000Z", "domain": "a.com"})
    assert a.timestamp_kind == "first_seen" and matching.match(a)[0]["relation"] == "about"


# ---------------------------------------------------------------- every company, end to end (made-up headlines, offline)
def test_every_company_goes_through_the_whole_chain(tmp_path, monkeypatch):
    """One plain headline per company: each must link to exactly that company as "about" and be exported for FinBERT."""
    monkeypatch.setattr(store, "PROCESSED", tmp_path)
    db = mongomock.MongoClient(tz_aware=True).db
    arts = [art(f"{names[0]} shares rise after Q2 results beat estimates", f"https://a.com/{i}", i / 10)
            for i, names in enumerate(live.NAMES.values())]
    stats = store.ingest(db, arts, "live")
    assert stats["about"] == stats["new"] == len(live.NAMES) == 146 and stats["mentioned"] == 0
    assert store.export_about(db) == 146
    assert {d["symbol"] for d in db.newsarticles.find()} == set(live.NAMES)
