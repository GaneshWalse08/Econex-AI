"""Module 9: the optimizer, whole shares, suggestions, the past-data test and the endpoints. Made-up prices only."""
import mongomock
import numpy as np
import pandas as pd
import pytest

from src.portfolio import drafts, evaluate, optimizer as O, suggest

SECTORS = pd.Series({f"S{i}": f"Sector{i % 4}" for i in range(12)})


def fake_closes(n=12, days=900, seed=0, start="2022-01-03"):
    """Made-up prices: one market factor plus noise; stock i is calmer when i is small."""
    rng = np.random.default_rng(seed)
    idx = pd.bdate_range(start, periods=days)
    market = rng.normal(0.0004, 0.009, days)
    r = np.column_stack([0.6 * market + rng.normal(0.0003, 0.006 + 0.002 * i, days) for i in range(n)])
    return pd.DataFrame(100 * np.cumprod(1 + r, axis=0), index=idx, columns=[f"S{i}" for i in range(n)])


@pytest.fixture()
def cov():
    r, _ = O.risk_window(fake_closes())
    return O.covariance(r)


def check(w, sectors, max_stock, max_sector):
    assert abs(w.sum() - 1) < 1e-6 and (w >= -1e-9).all()
    assert w.max() <= max_stock + 1e-6
    assert w.groupby(sectors.reindex(w.index)).sum().max() <= max_sector + 1e-6


@pytest.mark.parametrize("method", ["equal", "min_risk", "balanced_risk", "esg_tilt", "max_sharpe"])
def test_every_method_is_fully_invested_and_within_the_limits(cov, method):
    esg = pd.Series(np.linspace(30, 70, 12), index=cov.index)
    w, _ = O.weights(method, cov, SECTORS, 0.2, 0.35, esg=esg, mu=pd.Series(0.1, index=cov.index))
    check(w, SECTORS, 0.2, 0.35)


def test_lowest_risk_is_calmest_and_balanced_risk_shares_the_risk(cov):
    vol = {m: float(np.sqrt(w @ cov @ w)) for m in ("equal", "min_risk", "balanced_risk") for w in [O.weights(m, cov, SECTORS, 1, 1)[0]]}
    assert vol["min_risk"] < vol["balanced_risk"] < vol["equal"]
    w, _ = O.weights("balanced_risk", cov, SECTORS, 1, 1)
    rc = w * (cov.to_numpy() @ w) / (w @ cov @ w)
    assert rc.max() - rc.min() < 0.002  # every stock adds about 1/12 of the risk


def test_esg_tilt_reaches_its_target_and_skips_stocks_without_a_score(cov):
    esg = pd.Series(np.linspace(30, 70, 12), index=cov.index)
    esg.iloc[-1] = np.nan
    w, info = O.weights("esg_tilt", cov, SECTORS, 0.25, 0.5, esg=esg)
    assert w.iloc[-1] == 0
    assert info["esgTarget"] == pytest.approx(esg.mean() + O.ESG_TILT, abs=0.01)
    assert float((w * esg.fillna(0)).sum()) >= info["esgTarget"] - 1e-4


def test_impossible_limits_are_raised_with_a_note():
    s = SECTORS.iloc[:4]
    ms, mx, notes = O.fit_limits(s, 0.1, 0.1)
    assert ms == 0.25 and mx >= 0.25 and len(notes) == 2  # raised, and "every method gives the same answer"
    assert O.fit_limits(SECTORS, 0.2, 0.4)[2] == []
    with pytest.raises(ValueError, match="Too many stocks to keep"):
        O.fit_limits(pd.Series({f"K{i}": "X" for i in range(60)}), 0.5, 1, keep=[f"K{i}" for i in range(60)])


def test_a_stock_to_keep_stays_in_every_mix(cov):
    for m in ("min_risk", "balanced_risk"):
        w, _ = O.weights(m, cov, SECTORS, 0.3, 0.6, keep=["S11"])  # the jumpiest stock
        assert w["S11"] >= O.KEEP_MIN - 1e-6


def test_whole_shares_and_the_cash_left_over():
    target = pd.Series({"A": 0.5, "B": 0.3, "C": 0.2})
    price = pd.Series({"A": 3000.0, "B": 450.0, "C": 25000.0})
    out = O.allocate(target, price, 10000)
    shares = {h["symbol"]: h["shares"] for h in out["holdings"]}
    assert shares == {"A": 2, "B": 8}  # C costs more than its ₹2,000; the rest buys what is furthest below target
    assert out["notBought"] == ["C"]
    assert out["invested"] + out["cash"] == pytest.approx(10000)
    assert out["cash"] < min(price[["A", "B"]])  # nothing left that could still buy a share


def test_whole_shares_keep_to_the_limits():
    target = pd.Series({"A": 0.2, "B": 0.4, "C": 0.4})
    price = pd.Series({"A": 1900.0, "B": 100.0, "C": 100.0})
    sectors = pd.Series({"A": "X", "B": "Y", "C": "Y"})
    free = O.allocate(target, price, 10000)  # the ₹100 left after 1 A buys one more B: sector Y ends at 81 %
    assert {h["symbol"]: h["shares"] for h in free["holdings"]} == {"A": 1, "B": 41, "C": 40} and free["cash"] == 0
    capped = O.allocate(target, price, 10000, max_stock=0.4, sectors=sectors, max_sector=0.8)  # whole shares: 1 point past the limit is allowed
    assert {h["symbol"]: h["shares"] for h in capped["holdings"]} == {"A": 1, "B": 41, "C": 40} and capped["cash"] == 0
    one = O.allocate(pd.Series({"A": 0.5, "B": 0.5}), pd.Series({"A": 300.0, "B": 7000.0}), 10000, max_stock=0.5)
    assert all(h["weight"] <= 0.5 + O.LIMIT_SLACK + 1e-9 for h in one["holdings"])  # A stays near 50 %, even with a lot left


def test_nearly_all_the_money_is_used():
    """Three real-sized prices: giving up one share for others of another company uses the rest, close to the target."""
    price = pd.Series({"NTPC": 322.55, "HDFCBANK": 876.45, "INFY": 1098.90})
    target = pd.Series({"NTPC": 0.40, "HDFCBANK": 0.35, "INFY": 0.25})
    for amount in (25000, 100000, 500000):
        out = O.allocate(target, price, amount, max_stock=0.5, sectors=pd.Series({"NTPC": "P", "HDFCBANK": "B", "INFY": "I"}), max_sector=0.6)
        assert 0 <= out["cash"] < min(price) and out["cash"] < 0.005 * amount
        assert out["invested"] + out["cash"] == pytest.approx(amount)
        for h in out["holdings"]:
            assert abs(h["value"] - h["target"] * amount) <= max(price.max(), 0.01 * amount) + 0.01  # off by a share or so


def test_price_breaks_do_not_count_as_moves():
    c = fake_closes(2, 300)
    split = c.copy()
    split.iloc[150:, 0] /= 2
    assert O.daily_returns(split).iloc[150, 0] == 0.0


def test_build_describes_the_past_and_names_what_it_left_out():
    c = fake_closes(6, 900)
    c["NEW"] = np.nan
    c.iloc[-100:, c.columns.get_loc("NEW")] = 50.0
    info = pd.DataFrame({"sector": ["A", "A", "B", "B", "C", "C", "C"], "esgScore": [40, 50, 60, 55, None, 45, 50], "lastClose": 100.0}, index=[*c.columns[:6], "NEW"])
    out = O.build(c, info, 100000, 0.3, 0.5)
    assert out["leftOut"] == ["NEW"]
    f = out["methods"]["min_risk"]["facts"]
    assert 0 < f["volatility"] < 0.5 and -1 < f["worstFall"] < 0 and abs(sum(f["riskShare"].values()) - 1) < 1e-6
    assert set(out["methods"]) == set(O.METHODS)


def test_the_past_test_never_uses_future_prices():
    c = fake_closes(8, 800, start="2020-01-01")
    sectors = pd.Series({s: f"X{i % 3}" for i, s in enumerate(c.columns)})
    a, _, _ = evaluate.backtest(c, sectors, "2021-03-01", ("equal", "min_risk"))
    changed = c.copy()
    changed.loc["2022-06-01":] *= np.random.default_rng(5).uniform(0.5, 1.5, changed.loc["2022-06-01":].shape)
    b, _, _ = evaluate.backtest(changed, sectors, "2021-03-01", ("equal", "min_risk"))
    before = a["min_risk"].index < "2022-06-01"
    assert np.allclose(a["min_risk"][before], b["min_risk"][before])
    assert not np.allclose(a["min_risk"][~before], b["min_risk"][~before])


def test_the_bootstrap_finds_a_real_difference_and_not_a_fake_one():
    idx = pd.bdate_range("2018-01-01", periods=1500)
    rng = np.random.default_rng(3)
    base = pd.Series(rng.normal(0.0005, 0.01, 1500), idx)
    calmer = base * 0.6
    evaluate.DRAWS = 300
    assert evaluate.compare(calmer, base)["volatility"]["ci95"][1] < 0
    same = evaluate.compare(base + rng.normal(0, 1e-5, 1500), base)
    assert same["returnPerRisk"]["ci95"][0] < 0 < same["returnPerRisk"]["ci95"][1]


def stock_table():
    from src.reco.features import add_percentiles
    rng = np.random.default_rng(1)
    n = 30
    raw = pd.DataFrame({"symbol": [f"S{i}" for i in range(n)], "sector": [f"Sector{i % 5}" for i in range(n)], "quality": rng.uniform(5, 95, n),
                        "revenueGrowth": rng.normal(.1, .1, n), "netIncomeGrowth": rng.normal(.1, .3, n), "pe": rng.uniform(5, 80, n),
                        "dividendYield": rng.uniform(0, .06, n), "vol": rng.uniform(18, 50, n), "marketCap": rng.uniform(1e10, 1e13, n),
                        "esgScore": rng.uniform(25, 70, n), "worstFall": -rng.uniform(10, 60, n), "lastClose": rng.uniform(50, 500, n),
                        "lossMaking": False, "priceBreak": False})
    for p in "ESG":
        raw[f"esg{p}"] = rng.uniform(10, 90, n)
    return add_percentiles(raw).set_index("symbol")


def test_suggestions_pick_the_right_stocks_and_method():
    info = stock_table()
    p = {**suggest.NEUTRAL, "risk": "cautious"}
    you = suggest.candidates(info, "for_you", p)
    assert you["method"] == "min_risk" and len(you["picks"]) == suggest.SIZE
    assert pd.Series([x["sector"] for x in you["picks"]]).value_counts().max() <= 3
    assert suggest.candidates(info, "for_you", {**suggest.NEUTRAL, "esgImportance": "high"})["method"] == "esg_tilt"
    one = suggest.candidates(info, "sector", sectors=["Sector2"])
    assert {x["sector"] for x in one["picks"]} == {"Sector2"} and 2 <= len(one["picks"]) <= 6  # the bumpiest quarter is left out
    two = suggest.candidates(info, "sector", sectors=["Sector1", "Sector3"])
    assert set(pd.Series([x["sector"] for x in two["picks"]])) == {"Sector1", "Sector3"} and pd.Series([x["sector"] for x in two["picks"]]).value_counts().max() <= 6
    overall = suggest.candidates(info, "overall")
    assert pd.Series([x["sector"] for x in overall["picks"]]).value_counts().max() == 2 and len(overall["picks"]) <= 10
    with pytest.raises(ValueError):
        suggest.candidates(info, "sector", sectors=["Nope"])
    with pytest.raises(ValueError):
        suggest.candidates(info, "for_you")


def test_drafts_follow_their_one_rule():
    info = stock_table()
    info.loc["S3", "esgScore"] = np.nan                        # no score: never guessed, so never in "greenest"
    info.loc["S4", "lastClose"] = drafts.MAX_PRICE + 1
    info.loc["S5", ["quality", "dividendYield"]] = [10, 0.2]   # highest dividend, weak finances
    info.loc["S6", "lossMaking"] = True
    info.loc["S6", "dividendYield"] = 0.19
    ret = pd.Series({f"S{i}": i / 10 for i in range(30)}).drop("S29")
    by = {k: [p["symbol"] for p in drafts.candidates(info, k, ret)["picks"]] for k, t in drafts.THEMES.items() if t.group != "sector"}
    for k, picks in by.items():
        assert len(picks) == len(set(picks)) <= drafts.SIZE and "S4" not in picks, k
        assert info.loc[picks, "sector"].value_counts().max() <= 2, k
    assert "S3" not in by["greenest"] and not {"S5", "S6"} & set(by["dividends"])
    assert by["greenest"][0] == info.drop("S4")["esgScore"].idxmax() and by["calm"][0] == info.drop("S4")["vol"].idxmin()
    sound = info[(info["quality"] >= drafts.SOUND) & ~info["lossMaking"].eq(True)].index
    assert by["past_winners"][0] == max((s for s in sound if s not in ("S29", "S4")), key=lambda s: int(s[1:]))
    with pytest.raises(ValueError, match="Too few"):
        drafts.candidates(info, "banks")  # no such sector in the made-up table
    with pytest.raises(ValueError, match="unknown"):
        drafts.candidates(info, "get_rich")


def test_three_year_return_needs_three_years():
    c = fake_closes(2, 3 * O.YEAR + 50)
    c.iloc[:200, 1] = np.nan
    r = drafts.past_returns(c)
    assert r.iloc[0] == pytest.approx(c.iloc[-1, 0] / c.iloc[-3 * O.YEAR - 1, 0] - 1) and np.isnan(r.iloc[1])


def test_endpoints(client, auth, monkeypatch):
    from src.core import db as dbm
    db = mongomock.MongoClient(tz_aware=True).db
    monkeypatch.setattr(dbm, "get_db", lambda: db)
    body = {"symbols": ["S0", "S1", "S2"], "amount": 50000}
    assert client.post("/ml/portfolio/optimize", json=body).status_code == 401
    assert client.post("/ml/portfolio/optimize", json=body, headers=auth).status_code == 503  # no stock table yet
    info = stock_table().reset_index()
    info["priceDate"] = pd.Timestamp("2026-12-16", tz="UTC")
    db["recommendationfeatures"].insert_many(info.to_dict("records"))
    c = fake_closes(30, 900, start=str((pd.Timestamp.now() - pd.DateOffset(years=3)).date()))
    c[O_MARKET] = c.mean(axis=1)
    rows = [{"date": d.to_pydatetime(), "meta": {"symbol": s}, "adjClose": float(v)} for s in c.columns for d, v in c[s].items()]
    db["historicalprices"].insert_many(rows)
    r = client.post("/ml/portfolio/optimize", json=body, headers=auth)
    assert r.status_code == 200, r.text
    j = r.json()
    assert set(j["methods"]) == {"equal", "min_risk", "balanced_risk", "esg_tilt"} and j["market"]["days"] == O.WINDOW and j["pricesAsOf"] == "2026-12-16"
    assert client.post("/ml/portfolio/optimize", json={**body, "symbols": ["S0", "NOPE"]}, headers=auth).json()["detail"] == "No price for: NOPE"
    assert client.post("/ml/portfolio/optimize", json={**body, "amount": -5}, headers=auth).status_code == 422
    s = client.post("/ml/portfolio/suggest", json={"kind": "overall", "amount": 100000}, headers=auth).json()
    assert s["method"] == "balanced_risk" and set(s["methods"]) == {"balanced_risk", "equal"} and 2 <= len(s["picks"]) <= 10
    d = client.get("/ml/portfolio/drafts", headers=auth).json()
    assert {"greenest", "calm", "overall"} <= {x["kind"] for x in d["drafts"]} and d["marketVolatility"] > 0
    assert all(sum(h["weight"] for h in x["holdings"]) == pytest.approx(1) for x in d["drafts"])
    g = client.post("/ml/portfolio/suggest", json={"kind": "greenest", "amount": 1500}, headers=auth).json()  # too little for all 10
    m = g["methods"][g["method"]]
    assert g["tooDear"] and not m["notBought"] and m["invested"] + m["cash"] == pytest.approx(1500) and m["cash"] < 0.2 * 1500
    assert not {t["symbol"] for t in g["tooDear"]} & {h["symbol"] for h in m["holdings"]}
    assert client.post("/ml/portfolio/suggest", json={"kind": "get_rich", "amount": 1500}, headers=auth).status_code == 400
    since = str(c.index[-30].date())
    t = client.post("/ml/portfolio/track", json={"holdings": [{"symbol": "S0", "shares": 10}, {"symbol": "GONE", "shares": 1}], "cash": 50, "since": since}, headers=auth).json()
    assert t["start"]["date"] == since and len(t["series"]) == 30 and t["missing"] == ["GONE"]
    assert t["start"]["value"] == pytest.approx(10 * c["S0"].iloc[-30] + 50, abs=0.01) and t["start"]["nifty"] == t["start"]["value"]
    assert t["change"] == pytest.approx((10 * c["S0"].iloc[-1] + 50) / (10 * c["S0"].iloc[-30] + 50) - 1, abs=1e-6)


O_MARKET = "^NSEI"
