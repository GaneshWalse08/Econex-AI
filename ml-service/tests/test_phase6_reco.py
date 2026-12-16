"""Module 8: features, the three methods, limits, evaluation and the endpoint. Made-up stocks only."""
import mongomock
import numpy as np
import pandas as pd
import pytest

from src.reco import engine, evaluate, features

P = {"goal": "balanced", "risk": "adventurous", "esgImportance": "medium", "esgFocus": "balanced", "minEsg": "none",
     "preferredSectors": [], "avoidedSectors": [], "amount": None}


@pytest.fixture()
def df():
    rng = np.random.default_rng(1)
    n = 60
    raw = pd.DataFrame({"symbol": [f"S{i}" for i in range(n)], "sector": [f"Sector{i % 6}" for i in range(n)], "quality": rng.uniform(5, 95, n),
                        "revenueGrowth": rng.normal(.1, .1, n), "netIncomeGrowth": rng.normal(.1, .3, n), "pe": rng.uniform(5, 80, n),
                        "dividendYield": rng.uniform(0, .06, n), "vol": rng.uniform(18, 50, n), "marketCap": rng.uniform(1e10, 1e13, n),
                        "esgScore": rng.uniform(25, 70, n), "worstFall": -rng.uniform(10, 60, n), "lastClose": rng.uniform(50, 5000, n), "lossMaking": False, "priceBreak": False})
    for p in "ESG":
        raw[f"esg{p}"] = rng.uniform(10, 90, n)
    raw.loc[raw.index[:12], ["esgScore", "esgE", "esgS", "esgG"]] = np.nan
    for c in ("esgReliability", "claimsToReview", "claims"):
        raw[c] = None
    return features.add_percentiles(raw)


def test_price_stats_ignore_unadjusted_splits_and_need_a_year():
    days = pd.bdate_range("2023-01-02", periods=700)
    close = pd.Series(100 * np.cumprod(1 + np.random.default_rng(0).normal(0, .01, 700)), days)
    split = close.copy()
    split.iloc[400:] *= 0.5
    a, b = features.price_stats(close), features.price_stats(split)
    assert b["priceBreak"] and not a["priceBreak"] and abs(a["vol"] - b["vol"]) < 1 and abs(a["worstFall"] - b["worstFall"]) < 2
    assert 14 < a["vol"] < 18
    assert features.price_stats(close.iloc[:100])["vol"] is None


def test_missing_stays_missing_and_direction_is_right(df):
    assert df["E"].isna().sum() == 12 and df["quality"].notna().all()
    assert df.loc[df["vol"].idxmin(), "calm"] == 100 and df.loc[df["pe"].idxmin(), "value"] == 100
    loss = features.add_percentiles(pd.DataFrame({"pe": [-5.0, 10.0, 20.0]}))
    assert np.isnan(loss["value"][0]) and loss["value"][1] == 100  # a negative P/E is not "cheap"
    assert features.records(df)[0]["E"] is None


def test_collapsed_or_one_off_profit_does_not_look_cheap():
    assert features.cautious_pe(4.6, 58.3) == 58.3 and features.cautious_pe(4.0, 3.9) == 4.0
    assert features.cautious_pe(1.2, None) is None and features.cautious_pe(-3, 8) is None


def test_weights_sum_to_one_for_every_answer():
    for p in evaluate.random_profiles([f"Sector{i}" for i in range(6)], 200):
        w = engine.preference_weights(p)
        assert w.sum() == pytest.approx(1) and (w >= 0).all() and (w["sector"] > 0) == bool(p["preferredSectors"])
        assert w[list("ESG")].sum() == pytest.approx(engine.ESG_SHARE[p["esgImportance"]] * (1 - w["sector"]))


def test_limits_hold_in_rule_and_hybrid_for_every_answer(df):
    for p in evaluate.random_profiles(sorted(df["sector"].unique()), 120, seed=3):
        r = engine.recommend(df, p)
        assert r["eligible"] + sum(f["removed"] for f in r["funnel"]) == r["universe"] == 60
        for m in ("rule", "hybrid"):
            for i in r["methods"][m]:
                assert not i["brokenLimits"] and i["sector"] not in p["avoidedSectors"] and i["facts"]["lastClose"] <= p["amount"]
                assert p["minEsg"] == "none" or i["facts"]["esgScore"] >= engine.MIN_ESG[p["minEsg"]]
        ok = df[~engine.broken_limits(df, p).any(axis=1)]
        possible = ok.groupby("sector").size().clip(upper=engine.MAX_PER_SECTOR).sum()
        if possible >= 10:
            assert pd.Series([i["sector"] for i in r["methods"]["hybrid"]]).value_counts().max() <= engine.MAX_PER_SECTOR
        assert len(r["methods"]["hybrid"]) == min(10, len(ok))


def test_parts_add_up_to_the_rule_score(df):
    for i in engine.recommend(df, {**P, "preferredSectors": ["Sector1"]})["methods"]["rule"]:
        assert sum(x["points"] for x in i["parts"]) == pytest.approx(i["ruleScore"], abs=0.5) and 0 <= i["score"] <= 100


def test_missing_esg_never_helps(df):
    p = {**P, "esgImportance": "high"}
    one = df.iloc[[20]].copy()
    full, blank = one.assign(E=80.0, S=80.0, G=80.0), one.assign(E=np.nan, S=np.nan, G=np.nan)
    w = engine.preference_weights(p)
    both = pd.concat([full, blank], ignore_index=True)
    x = engine.matrix(both, p)
    rule = engine.rule_parts(x, w).sum(axis=1)
    assert rule[0] > rule[1]
    good = both.assign(**{f: 90.0 for f in engine.FEATURES if f not in "ESG"})
    c = engine.content_score(engine.matrix(good, p), w)
    assert c[0] > c[1]
    assert set("ESG") <= set(next(i for i in engine.recommend(df, p, 30)["methods"]["content"] if i["facts"]["esgScore"] is None or np.isnan(i["facts"]["esgScore"]))["missing"])


def test_preferences_change_the_list(df):
    inc = engine.recommend(df, {**P, "goal": "income"})["methods"]["hybrid"]
    gro = engine.recommend(df, {**P, "goal": "growth"})["methods"]["hybrid"]
    by = df.set_index("symbol")
    avg = lambda items, f: by.loc[[i["symbol"] for i in items], f].mean()  # noqa: E731
    assert avg(inc, "income") > avg(gro, "income") and avg(gro, "growth") > avg(inc, "growth")
    liked = engine.recommend(df, {**P, "preferredSectors": ["Sector2"]})["methods"]["hybrid"]
    assert sum(i["sector"] == "Sector2" for i in liked) > sum(i["sector"] == "Sector2" for i in engine.recommend(df, P)["methods"]["hybrid"])


def test_nothing_left_gives_an_empty_list_not_a_broken_limit(df):
    r = engine.recommend(df, {**P, "avoidedSectors": sorted(df["sector"].unique())})
    assert r["eligible"] == 0 and r["methods"]["rule"] == r["methods"]["hybrid"] == [] and r["methods"]["content"][0]["brokenLimits"] == ["avoidedSector"]


def test_preference_test_is_repeatable_and_baselines_ignore_limits(df):
    ps = evaluate.random_profiles(sorted(df["sector"].unique()), 40)
    a, _ = evaluate.preference_test(df, ps)
    b, _ = evaluate.preference_test(df, ps)
    assert a == b and a["hybrid"]["limitBreaks"] == a["rule"]["limitBreaks"] == 0 < a["largest"]["limitBreaks"]
    assert a["largest"]["variety"] == 0 < a["hybrid"]["variety"]


def test_past_features_never_use_the_future():
    days = pd.bdate_range("2021-01-04", periods=900)
    rng = np.random.default_rng(2)
    prices = pd.DataFrame({s: 100 * np.cumprod(1 + rng.normal(0, .01, 900)) for s in "AB"}, index=days)
    sectors = pd.Series({"A": "X", "B": "X"})
    st = [{"symbol": s, "periodEnd": pd.Timestamp("2023-03-31", tz="UTC"), "ratios": {"revenueGrowth": g, "netIncomeGrowth": g, "roe": g}, "raw": {"netIncome": 1.0}} for s, g in (("A", .1), ("B", .2))]
    early = evaluate.past_features(prices, st, sectors, pd.Timestamp("2023-06-30"))
    assert early["revenueGrowth"].isna().all()                       # results not public yet
    at = pd.Timestamp("2023-09-01")
    changed = prices.copy()
    changed.loc[changed.index > at] *= 5
    pd.testing.assert_frame_equal(evaluate.past_features(prices, st, sectors, at), evaluate.past_features(changed, st, sectors, at))


def test_endpoint(client, auth, df, monkeypatch):
    from src.core import db as dbm
    db = mongomock.MongoClient(tz_aware=True).db
    monkeypatch.setattr(dbm, "get_db", lambda: db)
    body = {"profile": {**P}, "limit": 5}
    assert client.post("/ml/recommend", json=body).status_code == 401
    assert client.post("/ml/recommend", json=body, headers=auth).status_code == 503
    now = pd.Timestamp.now(tz="UTC").to_pydatetime()
    db[features.COLLECTION].insert_many([{**r, "computedAt": now, "priceDate": now} for r in features.records(df)])
    r = client.post("/ml/recommend", json=body, headers=auth)
    assert r.status_code == 200 and {k: len(v) for k, v in r.json()["methods"].items()} == {"hybrid": 5, "rule": 5, "content": 5}
    assert client.post("/ml/recommend", json={"profile": {**P, "risk": "yolo"}}, headers=auth).status_code == 422
