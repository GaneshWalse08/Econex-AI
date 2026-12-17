"""Prices and stock facts for Module 9, read from the database."""
from __future__ import annotations

import pandas as pd

from src.core.db import HISTORICAL_PRICES

MARKET, VIX = "^NSEI", "^INDIAVIX"


def closes(db, symbols: list[str], start: pd.Timestamp | str) -> pd.DataFrame:
    """Adjusted closes, one column per symbol, dates as a plain (timezone-free) index. A missing day stays missing."""
    cur = db[HISTORICAL_PRICES].find({"meta.symbol": {"$in": list(symbols)}, "date": {"$gte": pd.Timestamp(start, tz="UTC").to_pydatetime()}},
                                     {"_id": 0, "date": 1, "meta.symbol": 1, "adjClose": 1})
    df = pd.DataFrame([{"d": d["date"], "s": d["meta"]["symbol"], "c": d["adjClose"]} for d in cur])
    if df.empty:
        return pd.DataFrame()
    df["d"] = pd.to_datetime(df["d"], utc=True).dt.tz_localize(None).dt.normalize()
    return df.pivot_table(index="d", columns="s", values="c", aggfunc="last").sort_index()


def stock_info(db) -> pd.DataFrame:
    """The Module 8 feature table (sector, ESG, latest close, size and the 0–100 features), index = symbol."""
    from src.reco import features
    df = features.load(db)
    return df.set_index("symbol") if not df.empty else df
