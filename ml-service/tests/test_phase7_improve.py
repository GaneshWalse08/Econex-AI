"""Module 9: improving a saved portfolio. Made-up prices only."""
import mongomock
import numpy as np
import pandas as pd
import pytest

from src.portfolio import improve as I, optimizer as O, suggest
from tests.test_phase7_portfolio import O_MARKET, fake_closes, stock_table


@pytest.fixture()
def setup():
    info = stock_table()
    closes = fake_closes(30, 900)
    info["lastClose"] = closes.iloc[-1]
    return info, closes


def test_trades_list_sells_first_and_adds_up():
    price = pd.Series({"A": 100.0, "B": 50.0, "C": 10.0})
    t = I.trades(pd.Series({"A": 5, "B": 4}), pd.Series({"A": 2, "B": 4, "C": 30}), price)
    assert [(x["symbol"], x["action"], x["change"]) for x in t] == [("A", "sell", -3), ("C", "buy", 30), ("B", "keep", 0)]
    assert t[0]["value"] == -300 and t[1]["value"] == 300


def test_improve_keeps_the_money_and_the_limits(setup):
    info, closes = setup
    shares = pd.Series({"S0": 100, "S1": 10, "S2": 10, "S3": 10, "S5": 10, "S6": 10})  # S0 is most of the money
    out = I.improve(shares, 500.0, closes, closes, info, "balanced_risk", 0.25, 0.5)
    total = float((shares * info["lastClose"].reindex(shares.index)).sum()) + 500
    assert out["total"] == pytest.approx(total)
    after = sum(h["value"] for h in out["after"]["holdings"]) + out["after"]["cash"]
    assert after == pytest.approx(total)
    assert max(h["weight"] for h in out["after"]["holdings"]) <= 0.25 + 1e-9
    by = {x["symbol"]: x for x in out["trades"]}
    for h in out["after"]["holdings"]:
        assert by[h["symbol"]]["before"] + by[h["symbol"]]["change"] == h["shares"]
    assert by["S0"]["action"] == "sell"  # far above the limit before
    assert out["before"]["facts"]["largest"] > out["after"]["facts"]["largest"]
    assert out["costEstimate"] == pytest.approx((out["sold"] + out["bought"]) * I.COST)
    assert set(out["frontier"]["points"]) >= {"before", "after", "equal", "min_risk"}


def test_swaps_and_shares_with_too_little_history(setup):
    info, closes = setup
    young = closes.copy()
    young.loc[young.index[:-100], "S7"] = np.nan  # listed 100 days ago: too little history to optimise
    shares = pd.Series({"S1": 20, "S2": 20, "S3": 20, "S4": 20, "S7": 5})
    out = I.improve(shares, 0.0, young, young, info, "min_risk", 0.4, 1.0, add=["S9"], drop=["S4"])
    after = {h["symbol"]: h["shares"] for h in out["after"]["holdings"]}
    assert out["stuck"] == ["S7"] and after["S7"] == 5  # left exactly as it was
    assert "S4" not in after and out["dropped"] == ["S4"]
    assert out["added"] == ["S9"] and "S9" in out["stocks"]
    assert out["before"]["facts"]["holdings"] == 4  # "today" still includes the share swapped out (S7 has too little history)
    assert "S4" in out["before"]["facts"]["riskShare"] and "S4" not in out["after"]["facts"]["riskShare"]
    with pytest.raises(ValueError):
        I.improve(pd.Series({"S1": 5, "S7": 5}), 0.0, young, young, info, "min_risk", 0.5, 1.0)


def test_outcomes_count_every_past_period():
    idx = pd.bdate_range("2018-01-01", periods=3 * O.YEAR + 1)
    up = pd.DataFrame({"A": 100 * 1.001 ** np.arange(len(idx)), "B": 50 * 1.001 ** np.arange(len(idx))}, index=idx)
    out = I.outcomes(pd.Series({"A": 0.5, "B": 0.5}), up, 1000)
    one = out["periods"]["1"]
    assert one["count"] == len(range(0, len(idx) - O.YEAR, I.STEP))
    assert one["worst"] == pytest.approx(1000 * 1.001 ** O.YEAR) and one["best"] == pytest.approx(one["worst"])  # a steady rise
    assert one["shareBelowStart"] == 0
    assert out["periods"]["5"]["count"] == 0  # not enough history: shown as missing, never as a number
    late = up.copy()
    late.loc[idx[:200], "B"] = np.nan  # history starts when the youngest share listed
    assert I.outcomes(pd.Series({"A": 0.5, "B": 0.5}), late, 1000)["from"] == idx[200].date().isoformat()


def test_frontier_rises_from_the_lowest_risk_mix(setup):
    info, closes = setup
    r, _ = O.risk_window(closes.iloc[:, :10])
    cov = O.covariance(r)
    mu = I.past_mean(closes.iloc[:, :10])
    curve = I.frontier(cov, mu, info["sector"].reindex(cov.index), 0.3, 0.6)
    lowest, _ = O.weights("min_risk", cov, info["sector"].reindex(cov.index), 0.3, 0.6)
    assert curve[0]["risk"] == pytest.approx(I.point(lowest, cov, mu)["risk"])
    assert all(b["ret"] >= a["ret"] - 1e-6 and b["risk"] >= a["risk"] - 1e-6 for a, b in zip(curve, curve[1:]))


def test_weak_shares_are_flagged_with_better_ranked_alternatives(setup):
    info, closes = setup
    big = I.improve(pd.Series({"S0": 10, "S5": 10, "S11": 300, "S2": 10}), 0.0, closes, closes, info, "balanced_risk", 0.3, 0.6)
    assert "tooBig" in {r["rule"] for w in big["weak"] if w["symbol"] == "S11" for r in w["reasons"]}
    price = info["lastClose"]
    shares = (10000 / price[["S0", "S1", "S2", "S29"]]).round().astype(int)  # the same money in each; S29 is by far the jumpiest
    out = I.improve(shares, 0.0, closes, closes, info, "balanced_risk", 0.3, 0.6)
    flagged = {w["symbol"]: w for w in out["weak"]}
    assert "riskHeavy" in {r["rule"] for r in flagged["S29"]["reasons"]} and flagged["S29"]["riskShare"] >= 1.5 * flagged["S29"]["weight"]
    ranked = list(suggest.engine.score_all(info.reset_index(), suggest.NEUTRAL)["hybrid"]["symbol"])
    for w in out["weak"]:
        for a in w["alternatives"]:
            assert a["symbol"] not in shares.index and info.at[a["symbol"], "sector"] == w["sector"]
            if w["rank"]:
                assert ranked.index(a["symbol"]) < ranked.index(w["symbol"])  # only better-ranked shares are offered


def test_improve_endpoint(client, auth, monkeypatch):
    from src.core import db as dbm
    db = mongomock.MongoClient(tz_aware=True).db
    monkeypatch.setattr(dbm, "get_db", lambda: db)
    info = stock_table().reset_index()
    info["priceDate"] = pd.Timestamp("2026-12-16", tz="UTC")
    c = fake_closes(30, 1400, start=str((pd.Timestamp.now() - pd.DateOffset(years=5)).date()))
    info["lastClose"] = c.iloc[-1].values
    db["recommendationfeatures"].insert_many(info.to_dict("records"))
    c[O_MARKET] = c.mean(axis=1)
    db["historicalprices"].insert_many([{"date": d.to_pydatetime(), "meta": {"symbol": s}, "adjClose": float(v)} for s in c.columns for d, v in c[s].items()])
    body = {"holdings": [{"symbol": f"S{i}", "shares": 10} for i in range(6)], "cash": 100, "goal": "esg_tilt"}
    assert client.post("/ml/portfolio/improve", json=body).status_code == 401
    r = client.post("/ml/portfolio/improve", json=body, headers=auth)
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["goal"] == "esg_tilt" and j["outcomes"]["nifty"]["from"] == j["outcomes"]["after"]["from"]
    assert j["outcomes"]["after"]["periods"]["1"]["count"] > 0 and j["pricesAsOf"] == "2026-12-16"
    assert j["after"]["facts"]["esgScore"] >= j["before"]["facts"]["esgScore"] - 1e-6
    bad = client.post("/ml/portfolio/improve", json={**body, "add": ["NOPE"]}, headers=auth)
    assert bad.status_code == 400 and bad.json()["detail"] == "No price for: NOPE"
    assert client.post("/ml/portfolio/improve", json={**body, "goal": "guess"}, headers=auth).status_code == 422
