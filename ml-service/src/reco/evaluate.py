"""How good are the three recommendation methods? Two separate tests.

  python -m src.reco.evaluate run [--no-db]

1. Preference test: 500 MADE-UP investor profiles (random answers), top 10 from each method and from two simple
   baselines (the 10 biggest companies; the 10 highest ESG scores). Measured per list:
     limitBreaks  share of the 10 that break one of the profile's limits
     fit          weighted average of the features the profile cares about (0–100). This uses the same weights as the
                  methods, so it shows whether they do what they claim, NOT whether the advice is good.
     topSector    share of the list in its biggest sector (lower = more spread)
     stability    share of the 10 that stay when every feature is nudged by a small random amount (sd 3 points)
   and over all profiles: variety (how different two profiles' lists are) and catalogue (share of stocks ever shown).
   There are no real users yet, so no test of what real people would pick.

2. Past-data test: every quarter from August 2023 the methods choose 10 stocks using only what was known then: prices up
   to that day, and annual statements at least 120 days after the year end. Equal weights, held one quarter, 0.2 % cost on what is traded.
   Compared with holding every stock equally. ESG, dividend, P/E and size are left out because ECONEX has no
   past versions of them, so this tests the price and accounts part only. Today's company list is used for the past (survivorship bias): the returns are
   flattered for every row alike, so only DIFFERENCES between rows mean anything. About 13 quarters is a very small sample.
"""
from __future__ import annotations

import argparse
import itertools
import json
import logging
import sys

import numpy as np
import pandas as pd

from src.fundamentals.quality import financial_quality
from src.ml.common import mlflow_log, now, register, save_evaluations
from src.reco import engine
from src.reco.features import add_percentiles, load, price_stats

log = logging.getLogger("reco.evaluate")
N, TOP = 500, 10
LABELS = {"hybrid": "Hybrid", "rule": "Rule-based", "content": "Content-based", "largest": "10 biggest companies (baseline)", "top_esg": "10 highest ESG scores (baseline)"}
COST = 0.002
LAG_DAYS = 120


def random_profiles(sectors: list[str], n: int = N, seed: int = 42) -> list[dict]:
    rng = np.random.default_rng(seed)
    out = []
    for _ in range(n):
        k = list(rng.permutation(sectors))
        like, avoid = int(rng.choice([0, 0, 1, 2, 3])), int(rng.choice([0, 0, 1, 2, 3]))
        out.append({"goal": rng.choice(list(engine.GOAL)), "risk": rng.choice(list(engine.RISK)), "esgImportance": rng.choice(list(engine.ESG_SHARE)),
                    "esgFocus": rng.choice(list(engine.ESG_SPLIT)), "minEsg": rng.choice(["none", "none", "average", "strong"]),
                    "preferredSectors": k[:like], "avoidedSectors": k[like:like + avoid], "amount": float(rng.choice([10_000, 50_000, 500_000]))})
    return out


def lists(df: pd.DataFrame, p: dict) -> dict[str, list[int]]:
    """Row numbers of the top 10 per method and baseline."""
    ranked = engine.score_all(df, p)
    out = {m: engine.pick(ranked[m], TOP, m)["i"].tolist() for m in engine.METHODS}
    out["largest"] = df["marketCap"].nlargest(TOP).index.tolist()
    out["top_esg"] = df["esgScore"].nlargest(TOP).index.tolist()
    return out


def preference_test(df: pd.DataFrame, profiles: list[dict], seed: int = 7) -> tuple[dict, pd.DataFrame]:
    df = df.reset_index(drop=True)
    rng = np.random.default_rng(seed)
    cols = [f for f in engine.FEATURES]
    rows, shown = [], {m: [] for m in LABELS}
    for j, p in enumerate(profiles):
        w, x, bad = engine.preference_weights(p), engine.matrix(df, p), engine.broken_limits(df, p).any(axis=1)
        nudged = df.copy()
        nudged[cols] = (df[cols] + rng.normal(0, 3, (len(df), len(cols)))).clip(0, 100)
        top, again = lists(df, p), lists(nudged, p)
        for m, idx in top.items():
            shown[m].append(frozenset(idx))
            if not idx:
                rows.append({"profile": j, "method": m, "size": 0})
                continue
            sub = x.loc[idx, w.index]
            known = sub.notna() * w
            rows.append({"profile": j, "method": m, "size": len(idx), "limitBreaks": float(bad[idx].mean()),
                         "fit": float(((sub.fillna(0) * w).sum(axis=1) / known.sum(axis=1)).mean()), "known": float(known.sum(axis=1).mean()),
                         "topSector": float(df.loc[idx, "sector"].value_counts(normalize=True).iloc[0]),
                         "stability": len(set(idx) & set(again[m])) / len(idx) if m in engine.METHODS else np.nan})
    t = pd.DataFrame(rows)
    pairs = list(itertools.islice(itertools.combinations(range(len(profiles)), 2), 0, None, max(1, len(profiles) * (len(profiles) - 1) // 2 // 5000)))
    summary = {}
    for m, g in t.groupby("method"):
        s = shown[m]
        summary[m] = {k: round(float(g[k].mean()), 4) for k in ("limitBreaks", "fit", "known", "topSector", "stability") if g[k].notna().any()}
        summary[m] |= {"lists": int((g["size"] > 0).sum()), "shortLists": int(((g["size"] > 0) & (g["size"] < TOP)).sum()), "emptyLists": int((g["size"] == 0).sum()),
                       "variety": round(float(np.mean([1 - len(s[a] & s[b]) / len(s[a] | s[b]) for a, b in pairs if s[a] and s[b]])), 4),
                       "catalogue": round(len(frozenset().union(*s)) / len(df), 4)}
    return summary, t


# ---------------------------------------------------------------- past data
PAST_PROFILES = {
    "cautious": {"goal": "preserve", "risk": "cautious"}, "balanced": {"goal": "balanced", "risk": "balanced"}, "growth": {"goal": "growth", "risk": "adventurous"},
}


def past_features(prices: pd.DataFrame, statements: list[dict], sectors: pd.Series, at: pd.Timestamp) -> pd.DataFrame:
    """The feature table as it could have been built on day `at`."""
    newest: dict[str, dict] = {}
    for d in statements:
        end = pd.Timestamp(d["periodEnd"]).tz_localize(None)
        if end + pd.Timedelta(days=LAG_DAYS) <= at and (d["symbol"] not in newest or end > newest[d["symbol"]]["end"]):
            newest[d["symbol"]] = {"end": end, "ratios": d.get("ratios") or {}, "raw": d.get("raw") or {}}
    past = prices.loc[:at]
    q = financial_quality([{"symbol": s, "sector": sectors[s], "values": {k: v for k, v in d["ratios"].items() if k not in ("pe", "pb")}} for s, d in newest.items()])
    rows = []
    for s in prices.columns:
        close = past[s].dropna()
        if len(close) < 2:
            continue
        r = (newest.get(s) or {}).get("ratios", {})
        ni = (newest.get(s) or {}).get("raw", {}).get("netIncome")
        rows.append({"symbol": s, "sector": sectors[s], **price_stats(close), "quality": (q.get(s) or {}).get("score"), "revenueGrowth": r.get("revenueGrowth"),
                     "netIncomeGrowth": r.get("netIncomeGrowth"), "lossMaking": None if ni is None else ni < 0, "esgScore": None, "lastClose": float(close.iloc[-1])})
    df = add_percentiles(pd.DataFrame(rows))
    return df[df["vol"].notna()].reset_index(drop=True)


def past_test(prices: pd.DataFrame, statements: list[dict], sectors: pd.Series, start: str = "2023-08-01") -> dict:
    days = prices.index
    dates = [days[days >= d][0] for d in pd.date_range(start, days[-1], freq="QS-AUG") if (days >= d).any()]
    if dates[-1] != days[-1]:
        dates.append(days[-1])
    if (dates[-1] - dates[-2]).days < 45:  # an unfinished last quarter would weigh as much as a full one
        dates.pop()
    tables = {d: past_features(prices, statements, sectors, d) for d in dates[:-1]}
    clean = prices.ffill().pct_change(fill_method=None)
    clean = clean.mask(clean.abs() >= 0.35, 0.0).fillna(0.0)
    growth = (1 + clean).cumprod()
    out = {}
    for name, prof in PAST_PROFILES.items():
        p = {**prof, "esgImportance": "low", "esgFocus": "balanced", "minEsg": "none", "preferredSectors": [], "avoidedSectors": [], "amount": None}
        rets: dict[str, list[float]] = {m: [] for m in (*engine.METHODS, "all")}
        held: dict[str, dict[str, float]] = {m: {} for m in rets}
        for a, b in zip(dates, dates[1:]):
            df = tables[a]
            ranked = engine.score_all(df, p)
            picks = {m: engine.pick(ranked[m], TOP, m)["symbol"].tolist() for m in engine.METHODS} | {"all": df["symbol"].tolist()}
            move = growth.loc[b] / growth.loc[a] - 1
            for m, syms in picks.items():
                new = dict.fromkeys(syms, 1 / len(syms))
                traded = sum(abs(new.get(s, 0) - held[m].get(s, 0)) for s in {*new, *held[m]})
                gross = float(move[syms].mean())
                rets[m].append((1 + gross) * (1 - COST * traded) - 1)
                held[m] = {s: w * (1 + move[s]) / (1 + gross) for s, w in new.items()}
        rng = np.random.default_rng(0)
        rows = {}
        for m, r in rets.items():
            r = np.array(r)
            rows[m] = {"perYear": float(np.prod(1 + r) ** (365.25 / (dates[-1] - dates[0]).days) - 1), "worstQuarter": float(r.min())}
            if m != "all":
                ex = r - np.array(rets["all"])
                boot = rng.choice(ex, (10000, len(ex))).mean(axis=1)
                rows[m] |= {"excessPerQuarter": float(ex.mean()), "ci95": [float(v) for v in np.percentile(boot, [2.5, 97.5])], "quartersAhead": int((ex > 0).sum())}
        out[name] = rows
    return {"profiles": out, "quarters": len(dates) - 1, "from": dates[0], "to": dates[-1], "stocks": [int(len(tables[d])) for d in dates[:-1]]}


def load_past(db) -> tuple[pd.DataFrame, list[dict], pd.Series]:
    sectors = pd.Series({c["symbol"]: c["sector"] for c in db["companies"].find({"inUniverse": True}, {"symbol": 1, "sector": 1})})
    px = pd.DataFrame([{"d": d["date"], "s": d["meta"]["symbol"], "c": d["adjClose"]} for d in db["historicalprices"].find(
        {"meta.symbol": {"$in": sectors.index.tolist()}, "date": {"$gte": pd.Timestamp("2020-07-01", tz="UTC").to_pydatetime()}}, {"_id": 0, "date": 1, "meta.symbol": 1, "adjClose": 1})])
    px["d"] = pd.to_datetime(px["d"], utc=True).dt.tz_localize(None).dt.normalize()
    st = list(db["financialfundamentals"].find({"source": "econex_statements"}, {"_id": 0, "symbol": 1, "periodEnd": 1, "ratios": 1, "raw.netIncome": 1}))
    return px.pivot_table(index="d", columns="s", values="c", aggfunc="last").sort_index(), st, sectors


def run(write: bool = True) -> dict:
    from src.core.db import get_db
    from scipy.stats import wilcoxon
    db = get_db()
    df = load(db)
    summary, t = preference_test(df, random_profiles(sorted(df["sector"].unique())))
    fit = t.pivot(index="profile", columns="method", values="fit").dropna()
    sig = {f"hybrid_vs_{m}": float(wilcoxon(fit["hybrid"], fit[m]).pvalue) for m in LABELS if m != "hybrid"}
    past = past_test(*load_past(db))
    log.info("preference test %s", json.dumps(summary, indent=1))
    log.info("past-data test %s", json.dumps(past, default=str, indent=1))
    metrics = {f"{m}_{k}": v for m, s in summary.items() for k, v in s.items()}
    if write:
        rid = mlflow_log("econex-m8-recommendations", engine.VERSION, {"profiles": N, "top": TOP, "stocks": len(df), "cost": COST}, metrics)
        notes = ["The 500 investor profiles are made up (random answers). No real investors were tested.",
                 "Fit uses the same weights as the methods: it shows whether they follow the profile, not whether the suggestions are good investments."]
        save_evaluations(db, [{"module": "M8", "task": "recommendation", "target": "top10", "model": m, "modelLabel": LABELS[m], "version": engine.VERSION,
                               "isBaseline": m in ("largest", "top_esg"), "selected": m == "hybrid", "results": s, "significance": sig,
                               "data": {"profiles": N, "stocks": len(df)}, "pastData": past if m == "hybrid" else None, "notes": notes,
                               "mlflowRunId": rid, "trainedAt": now()} for m, s in summary.items()])
        register("recommendation_hybrid", engine.VERSION, "recommendation", {k: v for k, v in summary["hybrid"].items()}, rid,
                 passed=summary["hybrid"]["limitBreaks"] == 0 and summary["hybrid"]["fit"] > summary["largest"]["fit"])
    return {"preference": summary, "significance": sig, "past": past}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["run"])
    ap.add_argument("--no-db", action="store_true")
    a = ap.parse_args()
    print(json.dumps(run(not a.no_db)["significance"]))
