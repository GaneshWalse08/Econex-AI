"""The three recommendation methods of Module 8. Pure functions: the website and the tests use the same code.

Profile → weights. How much each feature matters is read from one fixed table (preference_weights). It is a design
choice, not learned from data, because ECONEX has no record of what real investors chose.

  rule     1. remove stocks that break a limit; 2. points per feature: top third = full, middle third = half,
           bottom third = none; 3. points × weights, 0–100.
  content  compares the SHAPE of a stock with the shape of the wishes: cosine similarity between the weights and the
           stock's features around the middle (50). Does not know limits.
  hybrid   1. the same limits; 2. half rule rank, half content rank (ranks among the remaining stocks);
           3. at most 3 stocks per sector in the list, unless that leaves it short.

A missing feature earns no points (rule) and counts as "average" with a discount for the unknown part (content).
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from src.reco.features import FEATURES

VERSION = "m8-v1.0"
METHODS = ("hybrid", "rule", "content")
ESG_SHARE = {"low": 0.10, "medium": 0.25, "high": 0.40}
ESG_SPLIT = {"balanced": (1 / 3, 1 / 3, 1 / 3), "environment": (0.6, 0.2, 0.2), "social": (0.2, 0.6, 0.2), "governance": (0.2, 0.2, 0.6)}
GOAL = {
    "growth": {"growth": 0.45, "quality": 0.40, "value": 0.15},
    "income": {"income": 0.50, "quality": 0.35, "value": 0.15},
    "preserve": {"calm": 0.35, "quality": 0.35, "size": 0.20, "income": 0.10},
    "balanced": {"quality": 0.35, "growth": 0.20, "value": 0.20, "income": 0.15, "calm": 0.10},
}
RISK = {"cautious": {"calm": 0.30, "size": 0.10}, "balanced": {"calm": 0.10}, "adventurous": {}}
SECTOR_SHARE = 0.15                                              # only when the user named sectors they like
VOL_LIMIT_PCT = {"cautious": 40, "balanced": 75, "adventurous": None}  # keep the calmest x % of stocks
MIN_ESG = {"none": None, "average": 50.0, "strong": 60.0}
MAX_PER_SECTOR = 3


def preference_weights(p: dict) -> pd.Series:
    """Weights over FEATURES + "sector", summing to 1."""
    w = dict.fromkeys([*FEATURES, "sector"], 0.0)
    rest = {**GOAL[p["goal"]]}
    for k, v in RISK[p["risk"]].items():
        rest[k] = rest.get(k, 0) + v
    esg, total = ESG_SHARE[p["esgImportance"]], sum(rest.values())
    for k, v in rest.items():
        w[k] = v / total * (1 - esg)
    for k, v in zip("ESG", ESG_SPLIT[p["esgFocus"]]):
        w[k] = v * esg
    if p.get("preferredSectors"):
        w = {k: v * (1 - SECTOR_SHARE) for k, v in w.items()}
        w["sector"] = SECTOR_SHARE
    return pd.Series(w)


def matrix(df: pd.DataFrame, p: dict) -> pd.DataFrame:
    x = df[FEATURES].astype(float).copy()
    x["sector"] = np.where(df["sector"].isin(p.get("preferredSectors") or []), 100.0, 50.0 if p.get("preferredSectors") else np.nan)
    return x


def broken_limits(df: pd.DataFrame, p: dict) -> pd.DataFrame:
    """One True/False column per limit, in the order they are applied."""
    out = pd.DataFrame(index=df.index)
    out["noPriceHistory"] = df["vol"].isna()
    out["avoidedSector"] = df["sector"].isin(p.get("avoidedSectors") or [])
    cap = VOL_LIMIT_PCT[p["risk"]]
    out["tooBumpy"] = df["vol"] > np.nanpercentile(df["vol"], cap) if cap else False
    out["lossMaking"] = (df["lossMaking"] == True) if p["risk"] == "cautious" else False  # noqa: E712 (None means unknown)
    floor = MIN_ESG[p["minEsg"]]
    out["noEsgScore"] = df["esgScore"].isna() if floor else False
    out["esgTooLow"] = df["esgScore"] < floor if floor else False
    out["tooExpensive"] = df["lastClose"] > p["amount"] if p.get("amount") else False
    return out.astype(bool)


def rule_parts(x: pd.DataFrame, w: pd.Series) -> pd.DataFrame:
    """Points per feature; the columns add up to the 0–100 rule score."""
    steps = x.apply(lambda c: np.select([c >= 200 / 3, c >= 100 / 3], [1.0, 0.5], 0.0))
    steps["sector"] = (x["sector"] == 100).astype(float)
    return steps[w.index] * w * 100


def content_score(x: pd.DataFrame, w: pd.Series) -> pd.Series:
    c = ((x[w.index] - 50) / 50).fillna(0.0)
    norm = np.sqrt((c ** 2).sum(axis=1)) * np.sqrt((w ** 2).sum())
    cos = (c * w).sum(axis=1) / norm.replace(0, np.nan)
    known = (x[w.index].notna() * w).sum(axis=1) / w.sum()
    return 50 + 50 * (cos.fillna(0.0) * known)


def _rank01(s: pd.Series) -> pd.Series:
    return (s.rank(method="average") - 1) / max(1, len(s) - 1) * 100


def score_all(df: pd.DataFrame, p: dict) -> dict[str, pd.DataFrame]:
    """Every method's full ranking (best first) with columns symbol, sector, score."""
    df = df.reset_index(drop=True)
    w, x = preference_weights(p), matrix(df, p)
    limits = broken_limits(df, p)
    ok = ~limits.any(axis=1)
    rule, content = rule_parts(x, w).sum(axis=1), content_score(x, w)
    hybrid = 0.5 * _rank01(rule[ok]) + 0.5 * _rank01(content[ok])
    size = df["marketCap"].fillna(0)  # only to order exact ties

    def order(score: pd.Series) -> pd.DataFrame:
        t = pd.DataFrame({"i": score.index, "score": score.round(6), "size": size[score.index]})
        t = t.sort_values(["score", "size"], ascending=False)
        return pd.DataFrame({"i": t["i"], "symbol": df["symbol"].loc[t["i"]].values, "sector": df["sector"].loc[t["i"]].values, "score": t["score"]}).reset_index(drop=True)
    return {"rule": order(rule[ok]), "content": order(content), "hybrid": order(hybrid)}


def pick(ranking: pd.DataFrame, n: int, method: str) -> pd.DataFrame:
    if method != "hybrid":
        return ranking.head(n)
    keep = ranking[ranking.groupby("sector").cumcount() < MAX_PER_SECTOR].head(n)
    if len(keep) < n:  # few sectors left: fill up rather than return a short list
        keep = pd.concat([keep, ranking[~ranking["i"].isin(keep["i"])]]).head(n)
    return keep


def recommend(df: pd.DataFrame, p: dict, n: int = 10) -> dict:
    df = df.reset_index(drop=True)
    w, x, limits = preference_weights(p), matrix(df, p), broken_limits(df, p)
    parts, content = rule_parts(x, w), content_score(x, w)
    ranked = score_all(df, p)
    used = [f for f in w.index if w[f] > 0]
    funnel, left = [], pd.Series(True, index=df.index)
    for c in limits:  # each stock is counted once, at the first limit it breaks
        hit = left & limits[c]
        if hit.any():
            funnel.append({"limit": c, "removed": int(hit.sum())})
        left &= ~limits[c]
    out = {}
    for m in METHODS:
        items = []
        for rank, r in enumerate(pick(ranked[m], n, m).itertuples(), 1):
            i, row = r.i, df.loc[r.i]
            items.append({
                "rank": rank, "symbol": r.symbol, "sector": r.sector, "score": round(float(r.score), 1),
                "ruleScore": round(float(parts.loc[i].sum()), 1), "contentScore": round(float(content[i]), 1),
                "parts": [{"feature": f, "weight": round(float(w[f]), 4), "value": None if pd.isna(x.loc[i, f]) else round(float(x.loc[i, f]), 1),
                           "points": round(float(parts.loc[i, f]), 1)} for f in used],
                "brokenLimits": [c for c in limits if limits.loc[i, c]],
                "facts": {k: row.get(k) for k in ("vol", "worstFall", "esgScore", "esgReliability", "quality", "pe", "dividendYield", "revenueGrowth",
                                                  "netIncomeGrowth", "lossMaking", "claimsToReview", "claims", "lastClose", "priceBreak", "oneOffGain")},
                "missing": [f for f in used if f != "sector" and pd.isna(x.loc[i, f])],
            })
        out[m] = items
    cap = VOL_LIMIT_PCT[p["risk"]]
    return {"version": VERSION, "methods": out, "universe": len(df), "eligible": int(left.sum()), "funnel": funnel,
            "weights": {f: round(float(w[f]), 4) for f in used}, "volLimit": round(float(np.nanpercentile(df["vol"], cap)), 1) if cap else None}
