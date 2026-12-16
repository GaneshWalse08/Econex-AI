"""Phase 5 (Modules 6 + 7): headline linking, sentiment data handling, news timing and the impact test.
No network, trained model or database: fixtures are synthetic."""
from datetime import datetime

import numpy as np
import pandas as pd
import pytest

from src.news import aliases, gdelt, impact
from src.news import sentiment as st


# ---------------------------------------------------------------- linking headlines to companies
@pytest.mark.parametrize("symbol, title, expected", [
    ("INFY", "Infosys shares jump 4% after strong Q2 results", "Infosys"),
    ("SBIN", "SBI raises deposit rates for senior citizens", "SBI"),
    ("SBIN", "SBI Life Insurance reports higher premium income", None),        # a different listed company
    ("LT", "L&T Finance raises Rs 500 crore via bonds", None),
    ("ITC", "ITC Hotels lists on NSE after demerger", None),
    ("TITAN", "Missing Titan submarine: search continues", None),              # ambiguous name, no market word
    ("SAIL", "Ships sail through the Red Sea despite attacks", None),          # verb, not the company
])
def test_title_mentions(symbol, title, expected):
    assert aliases.title_mentions(symbol, title) == expected


def test_every_symbol_has_a_name_and_a_query():
    assert len(aliases.NAMES) == 146
    for sym in aliases.NAMES:
        assert aliases.NAMES[sym], sym
        q = aliases.gdelt_query(sym)
        assert "sourcecountry" not in q  # country and language are added by the collector


def test_gdelt_query_quotes_long_names_and_can_drop_short_ones():
    assert aliases.gdelt_query("INFY") == '("Infosys" OR Infy)'
    assert aliases.gdelt_query("INFY", short_terms=False) == '"Infosys"'
    assert aliases.gdelt_query("NTPC", short_terms=False) == '("NTPC Ltd" OR "NTPC Limited")'
    assert "&" not in aliases.gdelt_query("LT")
    assert all(aliases.gdelt_query(s, short_terms=False) for s in aliases.NAMES)  # every company stays searchable


def test_too_short_reply_is_retried_without_short_names_and_never_cached(monkeypatch, tmp_path):
    monkeypatch.setattr(gdelt, "RAW", tmp_path)
    monkeypatch.setattr(gdelt, "_NO_SHORT", set())
    queries = []

    def fake_get(params):
        queries.append(params["query"])
        if "Infy" in params["query"]:
            return {"articles": [], "error": "The specified phrase is too short."}
        return {"articles": [{"title": "Infosys wins deal", "url": "u", "seendate": "20260301T050000Z"}]}
    monkeypatch.setattr(gdelt, "_get", fake_get)
    arts = gdelt.fetch_window("INFY", datetime(2026, 3, 1), datetime(2026, 4, 1))
    assert len(arts) == 1 and len(queries) == 2 and "Infy" not in queries[1]
    files = list((tmp_path / "INFY").glob("*.json"))
    assert len(files) == 1 and "error" not in files[0].read_text(encoding="utf-8")
    gdelt.fetch_window("INFY", datetime(2026, 3, 1), datetime(2026, 4, 1))  # served from the cache
    assert len(queries) == 2


def test_month_windows_cover_months_without_gaps():
    w = gdelt.month_windows(12, datetime(2026, 12, 14))
    assert len(w) == 13 and w[0][0] == datetime(2025, 12, 1) and w[-1][1] == datetime(2026, 12, 15)
    assert all(a[1] == b[0] for a, b in zip(w, w[1:]))


# ---------------------------------------------------------------- Module 6 data
def test_parse_decisions_handles_apostrophes():
    assert st.parse_decisions("{'SpiceJet': 'neutral'}") == {"SpiceJet": "neutral"}
    assert st.parse_decisions("{'Sebi': 'neutral', 'Osian's Art Fund': 'negative'}") == {"Sebi": "neutral", "Osian's Art Fund": "negative"}


def test_grouped_split_keeps_a_headline_in_one_split():
    df = pd.DataFrame({"text": [f"h{i // 2}" for i in range(400)], "entity": "x", "label": 0})
    df["group"] = df["text"].map(st.norm_title)
    df["split"] = st.grouped_split(df)
    assert df.groupby("group")["split"].nunique().max() == 1
    share = df["split"].value_counts(normalize=True)
    assert 0.6 < share["train"] < 0.8 and 0.1 < share["test"] < 0.2


def test_mark_entity_is_case_insensitive():
    assert "targetco" in st.mark_entity("TCS beats estimates; infosys lags", "Infosys")
    assert st.mark_entity("no company", "") == "no company"


def test_vader_outputs_one_label_per_text():
    p = st.Vader().predict_proba(["Profit soars to record high", "Company reports huge loss and fraud", "Board meeting on Monday"])
    assert p.shape == (3, 3) and (p.sum(1) == 1).all()
    assert p.argmax(1).tolist() == [2, 0, 1]


def test_metrics_and_mcnemar():
    y = np.array([0, 1, 2, 2, 1, 0])
    prob = np.eye(3)[[0, 1, 2, 1, 1, 0]]
    m = st.metrics(y, prob)
    assert m["accuracy"] == pytest.approx(5 / 6) and m["perClass"]["positive"]["recall"] == 0.5
    assert st.mcnemar(y, y, y) is None
    assert 0 < st.mcnemar(y, y, np.zeros(6, int)) <= 1


# ---------------------------------------------------------------- Module 7 timing and test
def test_news_after_close_counts_for_next_trading_day():
    days = pd.DatetimeIndex(["2026-03-02", "2026-03-03", "2026-03-06"])  # 4th/5th: no trading
    seen = pd.Series(pd.to_datetime([
        "2026-03-02 09:00",   # 14:30 IST, before the close → same day
        "2026-03-02 10:30",   # 16:00 IST, after the close → next trading day
        "2026-03-03 12:00",   # 17:30 IST on the 3rd → the next trading day is the 6th
        "2026-03-06 12:00",   # after the last close we have → no day yet
    ], utc=True))
    out = impact.assign_trading_day(seen, days)
    assert out.iloc[0] == pd.Timestamp("2026-03-02") and out.iloc[1] == pd.Timestamp("2026-03-03")
    assert out.iloc[2] == pd.Timestamp("2026-03-06") and pd.isna(out.iloc[3])


def _prices(n=160, seed=0):
    rng = np.random.default_rng(seed)
    dates = pd.bdate_range("2026-01-01", periods=n)
    rows = []
    for sym in ("^NSEI", "AAA", "BBB"):
        c = 100 * np.exp(np.cumsum(rng.normal(0, 0.01, n)))
        rows += [{"symbol": sym, "date": d, "close": x, "volume": 1e6 * (1 + rng.random())} for d, x in zip(dates, c)]
    return pd.DataFrame(rows), dates


def test_panel_has_no_look_ahead_and_marks_no_news_days():
    prices, dates = _prices()
    news = pd.DataFrame({"symbol": ["AAA"], "date": [dates[100]], "newsCount": [2], "newsMean": [-0.6],
                         "newsShareNeg": [1.0], "newsSharePos": [0.0]})
    p = impact.build_panel(prices, news, dates[60])
    a = p[p.symbol == "AAA"].set_index("date")
    m = prices[prices.symbol == "^NSEI"].set_index("date")["close"]
    s = prices[prices.symbol == "AAA"].set_index("date")["close"]
    d, nxt = dates[100], dates[101]
    # target is tomorrow's return vs the market; features only use data up to today
    assert a.loc[d, "abnNext"] == pytest.approx(s[nxt] / s[d] - 1 - (m[nxt] / m[d] - 1))
    assert a.loc[d, "ret1"] == pytest.approx(s[d] / s[dates[99]] - 1)
    assert a.loc[d, "hasNews"] == 1 and a.loc[d, "newsMean"] == -0.6
    assert a.loc[dates[99], "hasNews"] == 0 and a.loc[dates[99], "newsMean"] == 0
    assert a.loc[dates[102], "news5Count"] == 2  # still inside the 5-day window
    assert p["date"].min() >= dates[60] and p["abnNext"].notna().all()


def test_walk_forward_never_trains_on_the_test_month():
    prices, dates = _prices(n=200)
    p = impact.build_panel(prices, pd.DataFrame(columns=["symbol", "date", "newsCount", "newsMean", "newsShareNeg", "newsSharePos"]), dates[60])
    out = impact.walk_forward(p, "abnormal_return", "linear", impact.PRICE_FEATURES)
    # spy: nothing the model is fitted on may have an outcome inside (or after) the month it predicts
    fits, real = [], impact.make_model
    import unittest.mock as um
    with um.patch.object(impact, "losses", wraps=impact.losses) as scored, um.patch.object(impact, "make_model", side_effect=lambda *a: fits.append(a) or real(*a)):
        again = impact.walk_forward(p, "abnormal_return", "linear", impact.PRICE_FEATURES)
    assert (again["pred"] == out["pred"]).all() and (again["naive"] == 0).all()
    n_test = out["date"].dt.to_period("M").nunique()
    assert len(fits) == n_test * (len(impact.GRID["linear"]["regression"]) + 1) and scored.call_count == n_test * len(impact.GRID["linear"]["regression"])
    first_test = out["date"].min()
    months = sorted(p["date"].dt.to_period("M").unique())
    assert pd.Timestamp(first_test).to_period("M") == months[impact.MIN_TRAIN_MONTHS]


def test_diebold_mariano_detects_a_clearly_better_model():
    rng = np.random.default_rng(1)
    dates = np.repeat(pd.bdate_range("2026-01-01", periods=120), 20)
    y = rng.normal(0, 0.02, len(dates))
    good = pd.DataFrame({"symbol": "x", "date": dates, "y": y, "pred": y + rng.normal(0, 0.005, len(y))})
    bad = good.assign(pred=y + rng.normal(0, 0.03, len(y)))
    dm = impact.diebold_mariano("abnormal_return", good, bad)
    assert dm["meanDiff"] < 0 and dm["p"] < 0.001
    assert impact._verdict(dm) == "news_helps"
    same = impact.diebold_mariano("abnormal_return", good, good)
    assert impact._verdict(same) == "not_enough_data" or same["p"] is None or same["meanDiff"] == 0


# ---------------------------------------------------------------- API guard rails
def test_sentiment_endpoint_validation_untrained_and_working(client, auth):
    from src.api import news as api
    url = "/ml/news/sentiment"
    assert client.post(url, json={"text": "Infosys profit rises"}).status_code == 401
    assert client.post(url, json={"text": "hi"}, headers=auth).status_code == 422
    assert client.post(url, json={"text": "x" * 501}, headers=auth).status_code == 422
    api._models.cache_clear()
    assert client.post(url, json={"text": "Infosys profit rises 12%"}, headers=auth).status_code == 503
    # with a stored selection (the rule-based model needs no files) the endpoint answers
    d = client.artifacts_dir / "news_sentiment"
    d.mkdir()
    (d / "selected.json").write_text('{"selected": "vader"}', encoding="utf-8")
    api._models.cache_clear()
    r = client.post(url, json={"text": "Infosys profit soars to a record high", "company": "Infosys"}, headers=auth)
    api._models.cache_clear()
    assert r.status_code == 200
    body = r.json()
    assert body["model"] == "vader" and body["result"]["label"] == "positive" and body["companyAware"] is False
    assert set(body["result"]["probabilities"]) == {"negative", "neutral", "positive"}
