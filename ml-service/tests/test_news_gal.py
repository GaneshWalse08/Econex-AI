"""Past headlines from GDELT's bulk files, and the parts of the Module 7 test that use them. No network."""
import gzip
import json
from datetime import date, datetime, timezone

import numpy as np
import pandas as pd
import pytest

from src.news import gal, impact

SEEN = datetime(2026, 9, 1, 9, 1, tzinfo=timezone.utc)


def row(**kw):
    return {"lang": "en", "title": "Infosys wins a large contract in Europe", "url": "https://www.livemint.com/a", "domain": "livemint.com",
            "outletName": "mint", "desc": "", "date": "2026-09-01T09:01:00.000Z", **kw}


def test_keep_takes_only_company_news_from_or_about_india():
    assert gal.keep(row(), SEEN)["title"] == "Infosys wins a large contract in Europe"
    assert gal.keep(row(lang="de"), SEEN) is None
    assert gal.keep(row(title="Monsoon reaches the coast of Kerala"), SEEN) is None
    assert gal.keep(row(domain="example.com"), SEEN) is None                       # foreign site, India not named
    assert gal.keep(row(domain="example.com", desc="The Indian company"), SEEN)
    assert gal.keep(row(domain="notlivemint.com"), SEEN) is None                   # only the real site or its subdomains


def test_keep_drops_quote_pages_and_old_articles():
    for t in ("Infosys Share Price, Infosys Stock Price, Live BSE/NSE", "Infosys Ltd Share Price Today,, INFY Share Price NSE, BSE",
              "infosys Forum Discussion on Market View"):
        assert gal.keep(row(title=t), SEEN) is None
    assert gal.keep(row(title="Infosys share price falls 4% after weak results"), SEEN)
    assert gal.keep(row(date="2026-03-01T00:00:00.000Z"), SEEN) is None


def test_time_is_when_gdelt_saw_it_never_the_sites_own_claim():
    k = gal.keep(row(date="2026-09-01T18:30:00.000Z"), SEEN)  # Indian time written as UTC
    assert k["seenAt"] == SEEN.isoformat()


def test_site_name_is_cut_but_a_real_dash_stays():
    assert gal.clean_title("TCS profit rises - Moneycontrol.com", "Moneycontrol") == "TCS profit rises"
    assert gal.clean_title("TCS - the next ten years", "mint") == "TCS - the next ten years"


def test_collect_day_removes_repeats_and_never_saves_a_half_day(monkeypatch, tmp_path):
    from concurrent.futures import ThreadPoolExecutor
    monkeypatch.setattr(gal, "RAW", tmp_path)
    body = gzip.compress("\n".join([json.dumps(row()), json.dumps(row(url="https://livemint.com/a?utm_source=x")), "broken"]).encode())
    monkeypatch.setattr(gal, "fetch", lambda t: body if t.minute == 1 else None)
    with ThreadPoolExecutor(2) as pool:
        r = gal.collect_day(date(2026, 9, 1), pool)
        assert (r["files"], r["kept"]) == (24, 1) and (tmp_path / "2026-09-01.json").exists()

        def broken(t):
            raise RuntimeError("HTTP 500")
        monkeypatch.setattr(gal, "fetch", broken)
        with pytest.raises(RuntimeError):
            gal.collect_day(date(2026, 9, 2), pool)
        assert not (tmp_path / "2026-09-02.json").exists()


def test_impact_refuses_a_history_with_a_missing_day(monkeypatch, tmp_path):
    monkeypatch.setattr(impact, "NEWS", tmp_path)
    pd.DataFrame({"symbol": ["INFY"], "relation": ["about"], "seenAt": [SEEN]}).to_parquet(tmp_path / "history_scored.parquet")
    f = tmp_path / "history_days.json"
    f.write_text('["2026-09-01", "2026-09-03"]')
    with pytest.raises(RuntimeError, match="2026-09-02"):
        impact.load_history()
    f.write_text('["2026-09-01", "2026-09-02"]')
    assert impact.load_history()[2] == pd.Timestamp("2026-09-02")


def test_holm_correction():
    h = impact.holm([0.01, None, 0.04, 0.03])
    assert h[1] is None and [round(x, 3) for x in (h[0], h[2], h[3])] == [0.03, 0.06, 0.06]


def _panel(link, n=80, seed=0):
    rng, rows = np.random.default_rng(seed), []
    for d in pd.bdate_range("2026-06-01", periods=n):
        for sec in ("A", "B"):
            mood = rng.choice([-0.6, 0.6])
            for k in "12":
                rows.append({"symbol": sec + k, "date": d, "newsCount": 2, "newsMean": mood, "abn1": 0.01 * np.sign(mood) if link else 0.01 * rng.choice([-1, 1]),
                             "abnNext": 0.001})
    return pd.DataFrame(rows)


def test_sector_record_finds_a_real_link_and_reports_chance():
    of = {"A1": "X", "A2": "X", "B1": "Y", "B2": "Y"}
    r = impact.sector_record(_panel(True), of)
    assert r["sameDay"]["same"] == r["sameDay"]["cases"] == 160 and 0.4 < r["sameDay"]["byChance"] < 0.6
    assert r["nextDay"] == {"cases": 0, "needed": 30, "same": None, "byChance": None, "ci95": None}  # moves too small to count
    # with no link the 95 % range must hold 50 % about 95 times in 100 (measured once over 200 panels: 94.5 %)
    ranges = [impact.sector_record(_panel(False, seed=s), of, draws=400)["sameDay"]["ci95"] for s in range(40)]
    assert np.mean([lo <= 0.5 <= hi for lo, hi in ranges]) >= 0.85


def test_live_reads_on_from_the_last_run_and_keeps_its_place_after_a_failure(monkeypatch):
    from tests.test_news_sectors import db_
    db, asked = db_(), []

    def fetch(t):
        asked.append(t)
        return gzip.compress(json.dumps(row(title="Infosys wins a large contract in Europe" if t.hour == 8 else "Wipro names a new finance chief",
                                            url=f"https://livemint.com/{t:%H}", desc="A short summary.", date=t.isoformat())).encode())
    monkeypatch.setattr(gal, "fetch", fetch)
    at = datetime(2026, 9, 1, 9, 0, tzinfo=timezone.utc)
    db.newscursors.insert_one({"_id": gal.CURSOR, "at": datetime(2026, 9, 1, 8, 0, tzinfo=timezone.utc)})
    r = gal.live(db, at)
    assert (r["status"], r["new"], len(asked)) == ("completed", 1, 12) and asked and min(asked) == datetime(2026, 9, 1, 8, 1, tzinfo=timezone.utc)
    it = db.newsitems.find_one({})
    assert (it["provider"], it["timestampKind"], it["mode"], it["description"]) == ("gdelt", "first_seen", "live", "A short summary.")
    assert db.newsarticles.find_one({})["symbol"] == "INFY"
    asked.clear()
    assert gal.live(db, datetime(2026, 9, 1, 9, 20, tzinfo=timezone.utc))["new"] == 1 and min(asked) == datetime(2026, 9, 1, 9, 1, tzinfo=timezone.utc)
    before = db.newscursors.find_one({"_id": gal.CURSOR})["at"]

    def broken(t):
        raise RuntimeError("HTTP 500")
    monkeypatch.setattr(gal, "fetch", broken)
    assert gal.live(db, datetime(2026, 9, 1, 11, 0, tzinfo=timezone.utc))["status"] == "failed"
    assert db.newscursors.find_one({"_id": gal.CURSOR})["at"] == before


def test_a_person_called_bob_is_not_bank_of_baroda():
    from src.news.aliases import title_mentions
    assert title_mentions("BANKBARODA", "TV painter Bob Ross created a landscape") is None
    assert title_mentions("BANKBARODA", "BoB shares rise 3%")


def test_changing_the_future_never_changes_a_past_prediction():
    """Leak test: scramble every outcome and feature from the second test month on; the first test month must not move."""
    from tests.test_phase5_news import _prices
    prices, dates = _prices(n=200)
    none = pd.DataFrame(columns=["symbol", "date", "newsCount", "newsMean", "newsShareNeg", "newsSharePos"])
    p = impact.build_panel(prices, none, dates[60])
    months = sorted(p["date"].dt.to_period("M").unique())
    first, later = months[impact.MIN_TRAIN_MONTHS], p["date"].dt.to_period("M") > months[impact.MIN_TRAIN_MONTHS]
    q = p.copy()
    cols = impact.PRICE_FEATURES + ["abnNext", "abnormal_return", "move_size"]
    q.loc[later, cols] = np.random.default_rng(5).normal(size=(later.sum(), len(cols)))
    # outcomes that only became known in the test month or later are scrambled too
    late = q["targetDate"] >= first.start_time
    q.loc[late, "abnormal_return"] = 9.0
    a, b = (impact.walk_forward(x, "abnormal_return", "linear", impact.PRICE_FEATURES) for x in (p, q))
    pick = lambda d: d[d["date"].dt.to_period("M") == first]["pred"].to_numpy()  # noqa: E731
    assert np.allclose(pick(a), pick(b))


def test_history_check_stops_on_bad_data(monkeypatch):
    monkeypatch.setattr(impact, "_sectors", lambda: {"INFY": "Information Technology"})
    d = pd.DataFrame({"symbol": ["INFY", "INFY"], "title": ["a", "b"], "url": ["https://x.in/1", "https://x.in/2"], "domain": "x.in",
                      "seenAt": pd.to_datetime([SEEN, SEEN]), "sentiment": "neutral", "sentimentScore": [0.1, 0.2]})
    lo, hi = pd.Timestamp("2026-09-01"), pd.Timestamp("2026-09-02")
    ok = impact.check_history(d, lo, hi)
    assert (ok["days"], ok["daysWithoutNews"], ok["companiesWithoutSector"]) == (2, 1, [])
    for bad, msg in ((d.assign(url="https://www.x.in/1?utm_source=a"), "repeated"), (d.assign(sentiment=None), "missing"), (d.assign(sentimentScore=3), "outside -1")):
        with pytest.raises(ValueError, match=msg):
            impact.check_history(bad, lo, hi)
    with pytest.raises(ValueError, match="outside the collected"):
        impact.check_history(d, hi, hi)


def test_wrong_links_found_by_reading_a_sample_stay_fixed():
    from src.news.aliases import title_mentions
    assert title_mentions("TCS", "How can Indians buy Claude-maker's shares? Know capital gains tax and TCS") is None
    assert title_mentions("TCS", "TCS shares rise as IT stocks climb") and title_mentions("TCS", "TCS bags deal to modernise BIS portal")
    assert title_mentions("TITAN", "Kunal Bahl went on to co-found Titan Capital") is None
    assert title_mentions("TITAN", "Titan shares jump 4% on jewellery sales")


def test_build_counts_a_page_once_even_when_gdelt_sees_it_again_weeks_later(monkeypatch, tmp_path):
    import numpy as np
    import pandas as pd
    from src.news import sentiment

    def row(title, url, at):
        return {"title": title, "url": url, "domain": "rediff.com", "seenAt": at, "date": at}
    rows = [row("Infosys wins a large order from a German carmaker", "https://www.rediff.com/a/infosys-order", "2026-06-25T10:00:00+00:00"),
            row("Infosys wins a large order from a German carmaker", "https://www.rediff.com/a/infosys-order", "2026-09-08T21:47:00+00:00"),  # same page
            row("Infosys wins a large order from a German carmaker", "https://www.rediff.com/b/copy", "2026-09-09T10:00:00+00:00"),  # same headline
            row("Infosys opens a new campus in Indore", "https://www.rediff.com/b/campus/20260717.htm", "2026-09-08T21:47:00+00:00"),  # old link date
            row("Infosys names a new finance chief", "https://www.rediff.com/b/cfo/20260908.htm", "2026-09-08T21:47:00+00:00")]
    (tmp_path / "2026-06-25.json").write_text(json.dumps({"rows": rows}), encoding="utf-8")
    monkeypatch.setattr(gal, "RAW", tmp_path)
    monkeypatch.setattr(gal, "PROCESSED", tmp_path)

    class Same:
        def predict_proba(self, titles, names):
            return np.tile([0.2, 0.6, 0.2], (len(titles), 1))
    monkeypatch.setattr(sentiment, "load_selected", lambda: ("same", Same(), True))
    out = gal.build()
    df = pd.read_parquet(tmp_path / "history_scored.parquet")
    assert (out["seenAgain"], out["oldLink"], len(df)) == (2, 1, 2)
    assert df["seenAt"].min() == pd.Timestamp("2026-06-25T10:00:00Z")


def test_listing_pages_are_not_news_but_price_news_is():
    for t in ("Used Maruti Suzuki Swift LXI (O) in New Delhi 2026 model, India at Best Price.", "Maruti Suzuki Fronx Fronx Price, Specs, Images, Colours",
              "Hero MotoCorp Splendor 2026: Price, Mileage, Expert Reviews", "A Comprehensive Guide to the Indian Oil e-Dealer Login Portal",
              "Tata Consultancy Services News: Latest News"):
        assert gal.NOT_NEWS.search(t), t
    for t in ("Maruti Suzuki raises car prices by 2%", "Infosys shares rise after latest news on US deal", "Maruti Suzuki says CNG bookings rise 40% after fuel price hikes"):
        assert not gal.NOT_NEWS.search(t), t
