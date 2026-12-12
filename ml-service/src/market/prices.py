"""Read access to stored daily prices (historicalprices time-series collection)."""
from datetime import datetime, timedelta, timezone

import pandas as pd
from pymongo.database import Database

from src.core import db as dbm

RANGE_DAYS = {"1M": 31, "3M": 92, "6M": 183, "1Y": 366, "3Y": 3 * 366, "5Y": 5 * 366, "10Y": 10 * 366, "MAX": None}
WARMUP_BARS_DAYS = 420  # ≈ 290 trading days: enough for SMA200 + MACD before the visible range


def load_prices(db: Database, symbol: str, since: datetime | None = None) -> pd.DataFrame:
    query = {"meta.symbol": symbol}
    if since:
        query["date"] = {"$gte": since}
    rows = list(db[dbm.HISTORICAL_PRICES].find(query, {"_id": 0, "meta": 0}).sort("date", 1))
    if not rows:
        return pd.DataFrame()
    df = pd.DataFrame(rows)
    df["date"] = pd.to_datetime(df["date"], utc=True).dt.tz_localize(None)
    return df.set_index("date").sort_index()


def range_start(range_key: str, now: datetime | None = None) -> datetime | None:
    days = RANGE_DAYS[range_key]
    if days is None:
        return None
    return (now or datetime.now(timezone.utc)) - timedelta(days=days)
