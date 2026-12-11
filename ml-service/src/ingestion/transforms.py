"""Pure transformation steps of the market pipeline (unit-tested without network or DB)."""
import math
from datetime import datetime

import pandas as pd

from src.market import analytics
from src.market.calendar import IST, quote_freshness, session_closed_for


def patch_missing_close(frame: pd.DataFrame, quote: dict | None, at: datetime) -> tuple[pd.DataFrame, list]:
    """Yahoo sometimes returns the latest daily bar with Open/High/Low/Volume but no Close.
    If the quote is for that same session and the session is over, the quote price IS the
    closing price → fill it and mark the bar src='quote'. Bars that still lack a close are
    dropped (never forward-filled). Returns (frame, patched_dates)."""
    f = frame.copy()
    f["src"] = "chart"
    patched = []
    missing = f.index[f["close"].isna()]
    for d in missing:
        if quote and quote["quoteTime"].astimezone(IST).date() == d.date() and session_closed_for(d.date(), at):
            f.loc[d, ["close", "adjClose", "src"]] = [quote["price"], quote["price"], "quote"]
            if quote.get("dayHigh"):
                f.loc[d, "high"] = max(f.loc[d, "high"], quote["dayHigh"])
            if quote.get("dayLow"):
                f.loc[d, "low"] = min(f.loc[d, "low"], quote["dayLow"])
            patched.append(d)
    return f.dropna(subset=["close"]), patched


def bars_to_documents(symbol: str, frame: pd.DataFrame, provider: str) -> list[dict]:
    docs = []
    for d, row in frame.iterrows():
        docs.append({
            "date": d.to_pydatetime(),
            "meta": {"symbol": symbol, "provider": provider},
            "open": float(row["open"]), "high": float(row["high"]), "low": float(row["low"]),
            "close": float(row["close"]),
            "adjClose": float(row["adjClose"]) if not math.isnan(row["adjClose"]) else float(row["close"]),
            "volume": float(row["volume"]) if not math.isnan(row["volume"]) else 0.0,
            "src": row.get("src", "chart"),
        })
    return docs


def has_new_action(frame: pd.DataFrame, column: str, last_seen: datetime | None) -> datetime | None:
    """Latest corporate-action date (column 'splits' or 'dividends') in `frame` that is newer
    than the stored one, else None. A new split rescales all past OHLC; a new dividend rescales
    past adjusted closes. Either way the symbol's stored history must be rebuilt."""
    events = frame.index[(frame[column].fillna(0) != 0)]
    if len(events) == 0:
        return None
    latest = events.max().to_pydatetime()
    if last_seen is None or latest > last_seen.replace(tzinfo=None):
        return latest
    return None


def has_new_split(frame: pd.DataFrame, last_split: datetime | None) -> datetime | None:
    return has_new_action(frame, "splits", last_split)


def build_quote_doc(inst, quote: dict, prev_close: float | None, at: datetime, name: str | None) -> dict:
    """Quote document for the `stocks` collection. prevClose comes from OUR stored history
    (last bar strictly before the quote's session date), not from provider metadata."""
    change = quote["price"] - prev_close if prev_close else None
    volume = quote.get("volume")
    return {
        "symbol": inst.symbol,
        "providerTicker": inst.provider_ticker,
        "kind": inst.kind,
        "name": name or quote.get("longName") or inst.name or inst.symbol,
        "sector": inst.sector,
        "last": quote["price"],
        "prevClose": prev_close,
        "change": change,
        "changePct": analytics.pct_change(quote["price"], prev_close),
        "dayHigh": quote.get("dayHigh"),
        "dayLow": quote.get("dayLow"),
        "volume": volume,
        "tradedValue": quote["price"] * volume if volume else None,
        "fiftyTwoWeekHigh": quote.get("fiftyTwoWeekHigh"),
        "fiftyTwoWeekLow": quote.get("fiftyTwoWeekLow"),
        "quoteTime": quote["quoteTime"],
        "fetchedAt": at,
        "freshness": quote_freshness(quote["quoteTime"], at),
        "provider": "yahoo",
    }


def mover_view(q: dict, sparkline: list[float] | None, market_cap: float | None) -> dict:
    keys = ("symbol", "name", "sector", "last", "prevClose", "change", "changePct", "volume", "tradedValue")
    return {**{k: q.get(k) for k in keys}, "exchange": "NSE", "marketCap": market_cap, "sparkline": sparkline or []}


def build_snapshot(stock_quotes: list[dict], index_quotes: list[dict], sparklines: dict[str, list[float]],
                   market_caps: dict[str, float], nifty_close: pd.Series | None, at: datetime,
                   universe_size: int) -> dict:
    gainers, losers = analytics.top_movers(stock_quotes, 10)
    view = lambda q: mover_view(q, sparklines.get(q["symbol"]), market_caps.get(q["symbol"]))  # noqa: E731
    vix = next((q for q in index_quotes if q["symbol"] == "^INDIAVIX"), None)
    latest_quote = max((q["quoteTime"] for q in stock_quotes), default=at)
    freshness = "DELAYED" if any(q["freshness"] == "DELAYED" for q in stock_quotes) else "EOD"
    return {
        "asOf": latest_quote,
        "fetchedAt": at,
        "sessionDate": latest_quote.astimezone(IST).date().isoformat(),
        "freshness": freshness,
        "provider": "yahoo",
        "universeSize": universe_size,
        "quotedCount": len(stock_quotes),
        "indices": [{k: q.get(k) for k in ("symbol", "name", "kind", "sector", "last", "prevClose", "change",
                                           "changePct", "quoteTime")} for q in index_quotes],
        "breadth": analytics.breadth(stock_quotes),
        "gainers": [view(q) for q in gainers],
        "losers": [view(q) for q in losers],
        "mostActiveByVolume": [view(q) for q in analytics.most_active(stock_quotes, "volume")],
        "mostActiveByValue": [view(q) for q in analytics.most_active(stock_quotes, "tradedValue")],
        "sectorPerformance": analytics.sector_performance(stock_quotes, index_quotes),
        "volatility": {
            "indiaVix": vix["last"] if vix else None,
            "indiaVixChangePct": vix["changePct"] if vix else None,
            "nifty20dRealizedVolPct": analytics.realized_vol(nifty_close) if nifty_close is not None else None,
        },
    }
