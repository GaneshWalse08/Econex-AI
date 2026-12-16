"""Module 7, sector view: the news mood of each sector per trading day, next to what the sector's shares really did.

One row per (sector, trading day) in newssectordaily.
  * A headline belongs to the first trading day whose 15:30 IST close comes after it was published. Days after the last stored
    close are "open": their news is counted, their price move stays empty until the close is loaded.
  * Sector move: the plain average of the day's returns of our companies in that sector (at least 2 with a price).
    relativePct is that minus the NIFTY 50. "Whole market" uses the NIFTY 50 itself and has no relative number.
  * nextPct / nextRelativePct: the trading day after.
This puts mood and move side by side. It does not prove that the news caused the move: many headlines describe a move that
has already happened.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pandas as pd

from src.core.db import HISTORICAL_PRICES
from src.news.impact import MARKET as INDEX, assign_trading_day
from src.news.sectors import MARKET, company_sectors

KEEP_DAYS = 120


def _prices(db, symbols: list[str], start: datetime) -> pd.DataFrame:
    cur = db[HISTORICAL_PRICES].find({"meta.symbol": {"$in": [*symbols, INDEX]}, "date": {"$gte": start}}, {"_id": 0, "date": 1, "meta.symbol": 1, "adjClose": 1})
    df = pd.DataFrame([{"symbol": d["meta"]["symbol"], "date": pd.Timestamp(d["date"]).tz_localize(None).normalize(), "close": d["adjClose"]} for d in cur])
    if df.empty:
        return df
    t = df.drop_duplicates(["symbol", "date"], keep="last").pivot(index="date", columns="symbol", values="close").sort_index()
    return t[t[INDEX].notna()] if INDEX in t else t.iloc[0:0]  # market calendar


def _next_weekdays(last: pd.Timestamp, until: pd.Timestamp) -> list[pd.Timestamp]:
    """Weekdays after the last stored close, up to the first one whose close is still to come. Exchange holidays correct
    themselves: the table is rebuilt each time, and a day without prices then no longer exists."""
    return list(pd.bdate_range(last + timedelta(days=1), until + timedelta(days=4)))


def build(db, at: datetime | None = None) -> dict:
    at = at or datetime.now(timezone.utc)
    cols = {"_id": 0, "publishedAt": 1, "region": 1, "sectors": 1}
    items = list(db["newsitems"].find({"sectors.0": {"$exists": True}, "publishedAt": {"$gte": at - timedelta(days=KEEP_DAYS)}}, cols))
    if not items:
        return {"rows": 0}
    first = min(pd.Timestamp(i["publishedAt"]) for i in items)
    cs = company_sectors(db)
    px = _prices(db, sorted(cs), (first - timedelta(days=15)).to_pydatetime())
    if px.empty:
        return {"rows": 0, "reason": "no market prices stored"}
    days = pd.DatetimeIndex([*px.index, *_next_weekdays(px.index[-1], pd.Timestamp(at).tz_convert("Asia/Kolkata").tz_localize(None).normalize())])
    news = pd.DataFrame([{"sector": s["sector"], "publishedAt": i["publishedAt"], "region": i.get("region"), "sentiment": s["sentiment"],
                          "score": s["sentimentScore"]} for i in items for s in i["sectors"]])
    news["date"] = assign_trading_day(pd.to_datetime(news["publishedAt"], utc=True), days)
    groups = dict(list(news.dropna(subset=["date"]).groupby(["sector", "date"])))
    ret = 100 * px.pct_change(fill_method=None)
    idx = ret[INDEX]
    rows, shown = [], [d for d in days if d >= news["date"].min() and (d in px.index or d <= news["date"].max())]
    num = lambda v: None if v is None or pd.isna(v) else round(float(v), 4)  # noqa: E731
    for sector in [MARKET, *sorted(set(cs.values()))]:
        if sector == MARKET:
            move, n = idx, None
        else:
            part = ret[[s for s, x in cs.items() if x == sector and s in ret]]
            n = part.notna().sum(axis=1)
            move = part.mean(axis=1).where(n >= 2)
        rel = None if sector == MARKET else move - idx
        nxt, nxt_rel = move.shift(-1), None if rel is None else rel.shift(-1)
        for d in shown:
            g = groups.get((sector, d))
            c = g["sentiment"].value_counts() if g is not None else {}
            rows.append({"sector": sector, "date": f"{d:%Y-%m-%d}", "closed": d in px.index,
                         "newsCount": 0 if g is None else int(len(g)), "indiaCount": 0 if g is None else int((g["region"] == "India").sum()),
                         **{k: int(c.get(k, 0)) for k in ("positive", "neutral", "negative")},
                         "scoreSum": 0.0 if g is None else float(g["score"].sum()),
                         "movePct": num(move.get(d)), "relativePct": None if rel is None else num(rel.get(d)), "marketPct": num(idx.get(d)),
                         "nextPct": num(nxt.get(d)), "nextRelativePct": None if nxt_rel is None else num(nxt_rel.get(d)),
                         "stocks": None if n is None or d not in n.index else int(n[d])})
    from pymongo import ReplaceOne
    col = db["newssectordaily"]
    col.create_index([("sector", 1), ("date", 1)], unique=True)
    col.bulk_write([ReplaceOne({"sector": r["sector"], "date": r["date"]}, r, upsert=True) for r in rows], ordered=False)
    col.delete_many({"date": {"$nin": sorted({r["date"] for r in rows})}})
    return {"rows": len(rows), "days": len(shown), "headlines": int(len(news))}
