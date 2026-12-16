"""One row of features per stock for Module 8.

  python -m src.reco.features        # rebuild the table (also runs after every end-of-day price update)

Every feature used for matching is on a 0–100 scale where higher = more of it:
  * E, S, G       the pillar scores of Module 3 as percentiles among the rated companies;
  * quality       the financial health score of Module 2 (already 0–100, sector-relative);
  * growth        percentile of last year's revenue growth and profit growth (mean of the two);
  * value         percentile of cheapness: the lower the P/E, the higher. Of the P/E on last year's profit and on the last
                  12 months' profit the HIGHER one counts, so a profit that has since collapsed does not look cheap. Unknown
                  if either profit is negative;
  * income        percentile of the dividend yield;
  * calm          percentile of calmness: the lower the 1-year volatility, the higher;
  * size          percentile of market cap.
A one-off gain (demerger, asset sale) makes the year's profit growth unknown.
A missing input stays missing (None). It is never turned into 0 or into an average here.
There is no "expected return" feature: ECONEX has no validated return forecast.
"""
from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd

log = logging.getLogger("reco.features")
COLLECTION = "recommendationfeatures"
FEATURES = ["E", "S", "G", "quality", "growth", "value", "income", "calm", "size"]
MIN_DAYS = 200          # trading days needed for a 1-year volatility
BREAK = 0.35            # a one-day move this big is an unadjusted demerger or split in our data, not a real move


def percentile(s: pd.Series) -> pd.Series:
    """0–100 rank among the stocks that have the value; ties share a rank."""
    n = s.notna().sum()
    return (s.rank(method="average") - 1) / (n - 1) * 100 if n > 1 else s * np.nan


def price_stats(close: pd.Series) -> dict:
    """1-year volatility (a year, %) and the worst fall of the last 3 years (%), from adjusted closes (date index)."""
    r = close.dropna().pct_change().dropna()
    breaks = r.abs() >= BREAK
    r = r.mask(breaks, 0.0)
    last = r[r.index > r.index[-1] - pd.Timedelta(days=365)] if len(r) else r
    path = (1 + r[r.index > r.index[-1] - pd.Timedelta(days=3 * 365)]).cumprod() if len(r) else r
    ok = len(last) >= MIN_DAYS
    return {"vol": float(last.std(ddof=1) * np.sqrt(252) * 100) if ok else None,
            "worstFall": float(((path / path.cummax().clip(lower=1.0)) - 1).min() * 100) if ok else None,
            "priceBreak": bool(breaks[breaks.index > breaks.index[-1] - pd.Timedelta(days=3 * 365)].any()) if len(r) else False}


def growth_percentile(df: pd.DataFrame) -> pd.Series:
    return pd.concat([percentile(df["revenueGrowth"]), percentile(df["netIncomeGrowth"])], axis=1).mean(axis=1, skipna=True)


def add_percentiles(df: pd.DataFrame) -> pd.DataFrame:
    """Raw columns → the 0–100 matching features."""
    out = df.copy()
    for c in ["esgE", "esgS", "esgG", "quality", "revenueGrowth", "netIncomeGrowth", "pe", "dividendYield", "vol", "marketCap"]:
        out[c] = pd.to_numeric(out[c], errors="coerce") if c in out else np.nan
    for p in "ESG":
        out[p] = percentile(out[f"esg{p}"])
    out["growth"] = growth_percentile(out)
    out["value"] = 100 - percentile(out["pe"].where(out["pe"] > 0))
    out["income"] = percentile(out["dividendYield"])
    out["calm"] = 100 - percentile(out["vol"])
    out["size"] = percentile(out["marketCap"])
    return out


def cautious_pe(year: float | None, trailing: float | None) -> float | None:
    return max(year, trailing) if year and trailing and year > 0 and trailing > 0 else None


def load_raw(db) -> pd.DataFrame:
    since = datetime.now(timezone.utc) - timedelta(days=3 * 366 + 10)
    comp = list(db["companies"].find({"inUniverse": True}, {"_id": 0, "symbol": 1, "name": 1, "sector": 1}))
    syms = [c["symbol"] for c in comp]
    px: dict[str, dict] = {s: {} for s in syms}
    for d in db["historicalprices"].find({"meta.symbol": {"$in": syms}, "date": {"$gte": since}}, {"_id": 0, "date": 1, "meta.symbol": 1, "adjClose": 1, "close": 1}):
        px[d["meta"]["symbol"]][pd.Timestamp(d["date"]).tz_localize(None).normalize()] = d["adjClose"] or d["close"]
    funds = {d["symbol"]: d for d in db["financialfundamentals"].find({"source": "econex_statements", "isLatest": True})}
    stats = {d["symbol"]: d for d in db["financialfundamentals"].find({"source": "yahoo_key_statistics"}).sort("asOfDate", 1)}
    esg = {d["symbol"]: d for d in db["esgscores"].find({"isLatest": True, "rated": True})}
    gw = {d["symbol"]: d for d in db["greenwashinganalyses"].find({}, {"symbol": 1, "summary": 1, "fiscalYear": 1})}
    rows = []
    for c in comp:
        s = c["symbol"]
        close = pd.Series(px[s], dtype=float).sort_index()
        f, k, e, g = funds.get(s) or {}, (stats.get(s) or {}).get("metrics", {}), esg.get(s), gw.get(s)
        ratios = f.get("ratios") or {}
        pillars = (e or {}).get("pillars") or {}
        one_off = any("one-off gain" in x for x in f.get("flags") or [])
        profits = [v for v in ((f.get("raw") or {}).get("netIncome"), k.get("netIncome")) if v is not None]
        rows.append({**c, **(price_stats(close) if len(close) > 1 else {"vol": None, "worstFall": None, "priceBreak": False}),
                     "lastClose": float(close.iloc[-1]) if len(close) else None, "priceDate": close.index[-1].to_pydatetime() if len(close) else None,
                     "quality": (f.get("financialQuality") or {}).get("score"), "fiscalYear": f.get("fiscalYear"),
                     "revenueGrowth": ratios.get("revenueGrowth"), "netIncomeGrowth": None if one_off else ratios.get("netIncomeGrowth"),
                     "pe": cautious_pe(ratios.get("pe"), k.get("pe")), "oneOffGain": one_off,
                     "lossMaking": min(profits) < 0 if profits else None,  # last year or the last 12 months
                     "dividendYield": k.get("dividendYield"), "marketCap": k.get("marketCap"),
                     "esgScore": (e or {}).get("esgScore"), **{f"esg{p}": (pillars.get(p) or {}).get("adjusted") for p in "ESG"},
                     "esgReliability": (e or {}).get("reliabilityBand"), "esgYear": (e or {}).get("fiscalYear"),
                     "claimsToReview": (g or {}).get("summary", {}).get("toReview"), "claims": (g or {}).get("summary", {}).get("claims")})
    return pd.DataFrame(rows)


def records(df: pd.DataFrame) -> list[dict]:
    """DataFrame → plain dicts with None for missing (NaN would reach JSON and MongoDB as a number)."""
    return [{k: (None if v is None or v is pd.NaT or (isinstance(v, float) and np.isnan(v)) else v.item() if isinstance(v, np.generic) else v)
             for k, v in r.items()} for r in df.astype(object).to_dict("records")]


def build(db) -> dict:
    df = add_percentiles(load_raw(db))
    at = datetime.now(timezone.utc)
    docs = [{**r, "computedAt": at} for r in records(df)]
    from pymongo import ReplaceOne
    if docs:
        db[COLLECTION].bulk_write([ReplaceOne({"symbol": d["symbol"]}, d, upsert=True) for d in docs])
        db[COLLECTION].delete_many({"symbol": {"$nin": [d["symbol"] for d in docs]}})
    missing = {f: int(df[f].isna().sum()) for f in FEATURES}
    log.info("features for %d stocks, missing: %s", len(docs), missing)
    return {"stocks": len(docs), "missing": missing}


def load(db) -> pd.DataFrame:
    df = pd.DataFrame(list(db[COLLECTION].find({}, {"_id": 0})))
    for c in ([] if df.empty else [*FEATURES, "vol", "worstFall", "esgScore", "lastClose", "marketCap"]):
        df[c] = pd.to_numeric(df[c], errors="coerce")
    return df


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    from src.core.db import get_db
    print(json.dumps(build(get_db())))
