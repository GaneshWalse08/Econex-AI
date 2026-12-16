"""Finnhub collection, sector tagging and the sector-by-day table. No network, no real database, synthetic values only."""
import io
import json
import urllib.error
from datetime import datetime, timedelta, timezone

import mongomock
import numpy as np
import pytest

from src.news import pipeline, sector_impact, sectors, store, world
from src.news.providers import finnhub
from src.news.providers.base import Article, NotConfigured, ProviderError

NOW = datetime.now(timezone.utc).replace(microsecond=0)
CS = {"HDFCBANK": "Banking", "INFY": "Information Technology", "SIEMENS": "Capital Goods"}


@pytest.fixture(autouse=True)
def _bulk(monkeypatch):
    """mongomock does not accept the current pymongo bulk operations: apply them one by one."""
    def bulk(self, ops, ordered=True):
        for o in ops:
            (self.replace_one if type(o).__name__ == "ReplaceOne" else self.update_one)(o._filter, o._doc, upsert=bool(o._upsert))
    monkeypatch.setattr(mongomock.collection.Collection, "bulk_write", bulk)


def db_():
    d = mongomock.MongoClient(tz_aware=True).db
    d.companies.insert_many([{"symbol": s, "sector": x} for s, x in CS.items()])
    return d


def row(i, title="Oil prices jump", **kw):
    return {"id": i, "headline": title, "summary": "", "url": f"https://x.com/{i}", "source": "Wire", "datetime": NOW.timestamp() - 60 * i, "category": "top", **kw}


class Reply(io.BytesIO):
    def __enter__(self): return self
    def __exit__(self, *a): return False


def provider(*replies):
    seen, left = [], list(replies)
    def opener(req, timeout):
        seen.append(req)
        r = left.pop(0)
        if isinstance(r, Exception):
            raise r
        return Reply(json.dumps(r).encode())
    waits = []
    return finnhub.FinnhubProvider("secret-key", opener, waits.append), seen, waits


def http(code):
    return urllib.error.HTTPError("https://finnhub.io", code, "x", {}, None)


class FakeModel:
    """Good for "banks", bad for everything else: shows that each sector is asked separately."""
    def predict_proba(self, titles, ents=None):
        return np.array([[0.0, 0.1, 0.9] if "bank" in e.lower() else [0.8, 0.1, 0.1] for e in ents])


LOAD = lambda: ("fake", FakeModel(), True)  # noqa: E731


# ---------------------------------------------------------------- Finnhub
def test_parse_drops_unusable_rows_and_keeps_the_highest_id():
    page, top = finnhub.parse([row(5), row(9, title=""), row(7, url="ftp://x"), row(6, datetime=None), row(4, summary="<b>Crude</b> up &amp; away")], "general")
    assert [a.provider_id for a in page.articles] == ["5", "4"] and page.skipped == 3 and top == 9
    assert page.articles[0].description is None and page.articles[1].description == "Crude up & away"
    assert page.articles[0].category == "general" and page.articles[0].published_at.tzinfo


def test_key_is_in_a_header_never_in_the_link():
    p, seen, _ = provider([])
    p.news("general", 12)
    assert "secret-key" not in seen[0].full_url and "minId=12" in seen[0].full_url and seen[0].get_header("X-finnhub-token") == "secret-key"


def test_busy_waits_and_retries_once_wrong_key_does_not():
    p, seen, waits = provider(http(429), [row(1)])
    assert len(p.news("general")[0].articles) == 1 and waits == [60]
    p, seen, waits = provider(http(401))
    with pytest.raises(ProviderError, match="did not accept"):
        p.news("general")
    assert len(seen) == 1 and not waits


def test_without_a_key_nothing_is_collected(monkeypatch):
    def none():
        raise NotConfigured("FINNHUB_API_KEY is not set")
    monkeypatch.setattr(finnhub, "FinnhubProvider", none)
    from src.news import gal
    monkeypatch.setattr(gal, "live", lambda db: {"status": "completed", "new": 3})  # the free Indian source still runs
    monkeypatch.setattr(pipeline, "process", lambda db: {})
    db = db_()
    r = pipeline.run_world(db)
    assert r["status"] == "not_configured" and r["gdelt"]["new"] == 3 and db.newsruns.count_documents({}) == 0


def test_world_run_asks_only_for_newer_articles_and_keeps_the_checkpoint_after_a_failure():
    db = db_()
    p, _, _ = provider([row(11, "Oil prices jump as supply tightens"), row(10, "Nvidia unveils a chip")], [], [], [])
    r = world.collect(db, p)
    assert (r["status"], r["new"]) == ("completed", 2) and db.newscursors.find_one({"_id": "finnhub:general"})["minId"] == 11
    assert world.collect(db, p)["status"] == "skipped"
    p, seen, _ = provider(http(400))
    assert world.collect(db, p, force=True)["status"] == "failed"
    assert "minId=11" in seen[0].full_url and db.newscursors.find_one({"_id": "finnhub:general"})["minId"] == 11
    assert db.newsitems.count_documents({}) == 2


def test_world_news_links_a_company_only_when_it_names_india():
    db = db_()
    mk = lambda i, t: Article("finnhub", str(i), t, f"https://x.com/{i}", "Wire", NOW, "published")  # noqa: E731
    store.ingest(db, [mk(1, "Siemens wins German rail contract"), mk(2, "Infosys shares jump as Nifty rallies")], "live")
    assert [x["symbol"] for x in db.newsarticles.find()] == ["INFY"]


# ---------------------------------------------------------------- sectors
@pytest.mark.parametrize("title, expected", [
    ("Indian Shares Retreat As Banks And IT Stocks Drag", {"Banking", "Information Technology"}),
    ("Oil prices jump after OPEC+ meeting", {"Oil, Gas & Consumable Fuels"}),
    ("Nvidia unveils new chip", {"Information Technology"}),
    ("HDFC Bank holds flat", {"Banking"}),
    ("Fed holds interest rates", {"Whole market"}),
    ("He fed the dog and it stocks shelves", set()),
    ("An apple a day", set()),
    ("Celebrity couple marries in Goa", set()),
])
def test_sector_tags(title, expected):
    assert {t["sector"] for t in sectors.tag(title, None, CS)} == expected


def test_summary_is_used_only_when_it_is_clear():
    assert [t["matchedIn"] for t in sectors.tag("SpiceX wins case", "The steel maker won.", CS)] == ["summary"]
    assert sectors.tag("Week in review", "Banks, steel, cement and oil all moved.", CS) == []


@pytest.mark.parametrize("title, model, expected", [
    ("India's current account deficit may rise to 1.7% of GDP", "positive", "negative"),
    ("US inflation cools to 2.1%", "negative", "positive"),
    ("US inflation cools to 2.1%", "neutral", "neutral"),
    ("Infosys profit rises", "positive", "positive"),
])
def test_a_rise_in_something_bad_is_bad_news(title, model, expected):
    assert sectors.correct(title, {"sentiment": model, "sentimentScore": {"positive": 0.9, "neutral": 0.0, "negative": -0.9}[model]})["sentiment"] == expected


def test_each_sector_gets_its_own_mood_and_nothing_is_read_twice():
    db = db_()
    store.ingest(db, [Article("marketaux", "1", "Banks rally while steel slumps", "https://x.com/1", "x", NOW, "published")], "live")
    assert sectors.update(db, load=LOAD) == {"read": 1, "withSector": 1}
    it = db.newsitems.find_one()
    assert {s["sector"]: s["sentiment"] for s in it["sectors"]} == {"Banking": "positive", "Metals & Mining": "negative"}
    assert it["region"] == "India" and sectors.update(db, load=LOAD) == {"read": 0}


# ---------------------------------------------------------------- sector by day
def test_daily_table_moves_gaps_and_open_days():
    db = mongomock.MongoClient(tz_aware=True).db
    db.companies.insert_many([{"symbol": "HDFCBANK", "sector": "Banking"}, {"symbol": "SBIN", "sector": "Banking"}, {"symbol": "DLF", "sector": "Realty"}])
    days = [datetime(2026, 12, d, tzinfo=timezone.utc) for d in (10, 11, 14, 15)]  # Thu, Fri, Mon, Tue
    px = {"^NSEI": [100, 101, 101, 102.01], "HDFCBANK": [100, 103, 103, 103], "SBIN": [100, 101, 101, 103.02], "DLF": [100, 110, 110, 110]}
    db.historicalprices.insert_many([{"meta": {"symbol": s}, "date": d, "adjClose": float(v)} for s, vs in px.items() for d, v in zip(days, vs)])
    def item(i, at, sector, s, score, region="India"):
        return {"_id": i, "publishedAt": at, "region": region, "sectors": [{"sector": sector, "sentiment": s, "sentimentScore": score}]}
    db.newsitems.insert_many([
        item("a", datetime(2026, 12, 11, 5, tzinfo=timezone.utc), "Banking", "positive", 0.8),
        item("b", datetime(2026, 12, 11, 11, tzinfo=timezone.utc), "Banking", "negative", -0.6, "World"),  # after the close: next trading day
        item("c", datetime(2026, 12, 15, 12, tzinfo=timezone.utc), "Whole market", "neutral", 0.0)])       # after the last stored close
    out = sector_impact.build(db, at=datetime(2026, 12, 16, 6, tzinfo=timezone.utc))
    assert out["headlines"] == 3
    r = {(x["sector"], x["date"]): x for x in db.newssectordaily.find()}
    b = r[("Banking", "2026-12-11")]
    assert (b["newsCount"], b["positive"], b["movePct"], b["relativePct"]) == (1, 1, 2.0, 1.0)
    assert r[("Banking", "2026-12-14")]["negative"] == 1 and r[("Banking", "2026-12-14")]["indiaCount"] == 0
    assert b["nextPct"] == 0.0 and r[("Banking", "2026-12-15")]["newsCount"] == 0
    assert r[("Realty", "2026-12-11")]["movePct"] is None  # one company is not a sector
    o = r[("Whole market", "2026-12-16")]
    assert o["newsCount"] == 1 and o["closed"] is False and o["movePct"] is None and r[("Whole market", "2026-12-15")]["movePct"] == 1.0
    sector_impact.build(db, at=NOW if NOW > datetime(2026, 12, 16, 6, tzinfo=timezone.utc) else datetime(2026, 12, 16, 7, tzinfo=timezone.utc))
    assert db.newssectordaily.count_documents({"sector": "Banking", "date": "2026-12-11"}) == 1


def test_rules_added_after_the_first_real_finnhub_run():
    from src.news import sectors
    from src.news.providers import finnhub
    cs = {"KOTAKBANK": "Banking"}
    names = lambda t: {x["sector"] for x in sectors.tag(t, None, cs)}  # noqa: E731
    assert "Infrastructure" not in names("Israeli military says it struck Hezbollah infrastructure in eastern Lebanon")
    assert "Banking" not in names("Crypto IPO market is tough, investment bank Houlihan Lokey says")
    assert names("Iran gas shortage hits industrial users") == {"Oil, Gas & Consumable Fuels"}
    assert names("Kotak Bank earnings optimism, brokerage upgrades") == {"Banking"}
    item = lambda t: {"title": t, "description": None, "sightings": [{"provider": "finnhub"}]}  # noqa: E731
    assert sectors.region(item("Kotak Bank to double cybersecurity spending")) == "India"
    assert sectors.region(item("Siemens raises outlook")) == "World"
    assert sectors.region(item("Investors cut reliance on oil")) == "World"
    page, _ = finnhub.parse([{"headline": "Oil steady near lows - Reuters", "source": "Reuters", "url": "https://x.com/a", "datetime": 1765800000, "id": 1}], "general")
    assert page.articles[0].title == "Oil steady near lows"
