"""The ready-made portfolios and 3-year returns, computed once after each close and read from the database.

Building them reads 4 years of prices of every company. Stored, the page opens at once, also on a small free server.
"""
from __future__ import annotations

from datetime import datetime, timezone

import pandas as pd

from src.portfolio import data, drafts, optimizer as O

COLLECTION = "portfoliodrafts"
HISTORY_YEARS = 4


def since() -> pd.Timestamp:
    return pd.Timestamp.now(tz="UTC").tz_localize(None).normalize() - pd.DateOffset(years=HISTORY_YEARS)


def price_day(info: pd.DataFrame) -> str | None:
    d = info["priceDate"].dropna().max()
    return d.date().isoformat() if pd.notna(d) else None


def build(db, info: pd.DataFrame) -> tuple[dict, pd.Series]:
    from src.api.recommend import _clean as clean
    closes = data.closes(db, [*info.index, data.MARKET], since())
    market = closes.pop(data.MARKET) if data.MARKET in closes else None
    vol = float(O.daily_returns(market.to_frame()).iloc[-O.YEAR:, 0].std() * O.YEAR ** 0.5) if market is not None else None
    doc = clean({"drafts": drafts.build_all(info, closes), "marketVolatility": vol, "pricesAsOf": price_day(info),
                 "generatedAt": datetime.now(timezone.utc).isoformat()})
    return doc, drafts.past_returns(closes)


def stamp(db, info: pd.DataFrame) -> str:
    """Stored results are used only for the stock table they were computed from."""
    return f"{len(info)}|{price_day(info)}|{info['computedAt'].max()}"


def refresh(db) -> dict:
    info = data.stock_info(db)
    doc, ret = build(db, info)
    db[COLLECTION].replace_one({"_id": "latest"}, {"_id": "latest", "stamp": stamp(db, info), "result": doc,
                                                   "returns": [{"symbol": s, "value": float(v)} for s, v in ret.items() if pd.notna(v)]}, upsert=True)
    return {"drafts": len(doc["drafts"]), "pricesAsOf": doc["pricesAsOf"]}


def load(db, info: pd.DataFrame) -> dict | None:
    d = db[COLLECTION].find_one({"_id": "latest"})
    return d if d and d["stamp"] == stamp(db, info) else None
