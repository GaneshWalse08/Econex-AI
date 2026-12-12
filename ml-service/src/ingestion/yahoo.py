"""Yahoo Finance adapter (via yfinance). The ONLY module that calls the provider, so it can
be swapped for a licensed data vendor later without touching the pipeline.

Licence note: Yahoo data is unofficial, delayed, and for personal/research use; it is used
here for an academic prototype and labelled accordingly in the UI.
"""
import logging
import math
import warnings
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import pandas as pd

warnings.filterwarnings("ignore", category=FutureWarning)
import yfinance as yf  # noqa: E402

log = logging.getLogger(__name__)
PROVIDER = "yahoo"


def download_daily(tickers: list[str], period: str) -> dict[str, pd.DataFrame]:
    """Daily OHLCV (unadjusted OHLC + Adj Close, plus dividends/splits) per ticker.
    Returns {ticker: frame with columns open, high, low, close, adjClose, volume, dividends, splits}.
    Rows without an Open are dropped; a missing Close is kept (NaN) so the caller can patch it."""
    raw = yf.download(tickers, period=period, interval="1d", group_by="ticker", auto_adjust=False,
                      actions=True, progress=False, threads=True)
    frames: dict[str, pd.DataFrame] = {}
    if raw is None or raw.empty:
        return frames
    level0 = set(raw.columns.get_level_values(0)) if raw.columns.nlevels == 2 else set()
    for t in tickers:
        if t not in level0:
            continue
        f = raw[t].rename(columns={"Open": "open", "High": "high", "Low": "low", "Close": "close",
                                   "Adj Close": "adjClose", "Volume": "volume", "Dividends": "dividends",
                                   "Stock Splits": "splits"})
        f = f.dropna(subset=["open"])
        if f.empty:
            continue
        for col in ("dividends", "splits"):
            if col not in f:
                f[col] = 0.0
        f.index = pd.to_datetime(f.index).tz_localize(None).normalize()
        frames[t] = f[["open", "high", "low", "close", "adjClose", "volume", "dividends", "splits"]]
    return frames


def _clean(v):
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else f


def fetch_quote(ticker: str) -> dict | None:
    """Latest quote from Yahoo chart metadata (regularMarketPrice/Time, day range, volume)."""
    try:
        m = yf.Ticker(ticker).get_history_metadata()
    except Exception as exc:  # provider errors must not abort the whole batch
        log.warning("quote failed for %s: %s", ticker, exc)
        return None
    price = _clean(m.get("regularMarketPrice"))
    qtime = m.get("regularMarketTime")
    if price is None or qtime is None:
        return None
    if not isinstance(qtime, datetime):
        qtime = pd.Timestamp(qtime, unit="s", tz="UTC")
    return {
        "ticker": ticker,
        "price": price,
        "quoteTime": pd.Timestamp(qtime).to_pydatetime(),
        "dayHigh": _clean(m.get("regularMarketDayHigh")),
        "dayLow": _clean(m.get("regularMarketDayLow")),
        "volume": _clean(m.get("regularMarketVolume")),
        "fiftyTwoWeekHigh": _clean(m.get("fiftyTwoWeekHigh")),
        "fiftyTwoWeekLow": _clean(m.get("fiftyTwoWeekLow")),
        "longName": m.get("longName") or m.get("shortName"),
        "currency": m.get("currency"),
    }


def fetch_quotes(tickers: list[str], workers: int = 8) -> dict[str, dict]:
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = pool.map(fetch_quote, tickers)
    return {q["ticker"]: q for q in results if q}


# Yahoo "key statistics" fields we keep. Ratios are Yahoo's aggregation of reported data and
# are labelled as such; Phase 3 recomputes ratios from statements/annual reports.
PROFILE_FIELDS = {
    "marketCap": "marketCap", "trailingPE": "pe", "priceToBook": "pb", "returnOnEquity": "roe",
    "returnOnAssets": "roa", "debtToEquity": "debtToEquity", "currentRatio": "currentRatio",
    "operatingMargins": "operatingMargin", "profitMargins": "netMargin", "revenueGrowth": "revenueGrowth",
    "earningsGrowth": "earningsGrowth", "totalRevenue": "revenue", "netIncomeToCommon": "netIncome",
    "trailingEps": "eps", "freeCashflow": "freeCashFlow",
    "beta": "beta", "bookValue": "bookValue", "sharesOutstanding": "sharesOutstanding",
}


def dividend_yield(info: dict) -> float | None:
    """Dividend yield as a RATIO (0.0047 = 0.47%), computed from rupee amounts rather than taken
    from Yahoo's yield fields: `trailingAnnualDividendYield` was observed as 0.0 for NSE stocks
    that did pay dividends (e.g. RELIANCE, Dec 2026) and `dividendYield` has changed units
    (ratio vs percent) across yfinance versions. Indicated annual dividend / current price;
    falls back to the trailing rate only when it is positive. None if not computable."""
    price = _clean(info.get("currentPrice")) or _clean(info.get("regularMarketPrice"))
    if not price or price <= 0:
        return None
    rate = _clean(info.get("dividendRate"))
    if rate is None or rate <= 0:
        trailing = _clean(info.get("trailingAnnualDividendRate"))
        rate = trailing if trailing and trailing > 0 else rate
    if rate is None:
        return None
    return rate / price


def profile_metrics(info: dict) -> dict:
    metrics = {dst: _clean(info.get(src)) for src, dst in PROFILE_FIELDS.items()}
    metrics["dividendYield"] = dividend_yield(info)
    return metrics


def fetch_profile(ticker: str) -> dict | None:
    try:
        info = yf.Ticker(ticker).info
    except Exception as exc:
        log.warning("profile failed for %s: %s", ticker, exc)
        return None
    if not info or not (info.get("longName") or info.get("shortName")):
        return None
    return {
        "ticker": ticker,
        "name": info.get("longName") or info.get("shortName"),
        "industry": info.get("industry"),
        "yahooSector": info.get("sector"),
        "description": info.get("longBusinessSummary"),
        "website": info.get("website"),
        "country": info.get("country"),
        "currency": info.get("currency"),
        "metrics": profile_metrics(info),
    }


def fetch_profiles(tickers: list[str], workers: int = 4) -> dict[str, dict]:
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = pool.map(fetch_profile, tickers)
    return {p["ticker"]: p for p in results if p}


def fetch_statements(ticker: str) -> dict | None:
    """Annual income statement, balance sheet and cash-flow statement (consolidated, as published
    on Yahoo), plus quarterly income/balance and the major-holders snapshot. Returns
    {"income", "balance", "cashflow", "currency", "qIncome", "qBalance", "holders"} or None. `currency` is the
    REPORTING currency, which is not always INR (e.g. Infosys reports in USD)."""
    try:
        t = yf.Ticker(ticker)
        out = {"income": t.income_stmt, "balance": t.balance_sheet, "cashflow": t.cashflow}
        out["currency"] = (t.info or {}).get("financialCurrency")
        # Same Ticker object, so no extra session: quarters and the holders snapshot.
        for key, attr in (("qIncome", "quarterly_income_stmt"), ("qBalance", "quarterly_balance_sheet"),
                          ("holders", "major_holders")):
            try:
                out[key] = getattr(t, attr)
            except Exception as exc:  # optional extras: their absence must not drop the annual data
                log.info("%s %s unavailable: %s", ticker, attr, exc)
                out[key] = None
    except Exception as exc:  # provider hiccup for one symbol must not stop the batch
        log.warning("statements %s failed: %s", ticker, exc)
        return None
    if all(out[k] is None or out[k].empty for k in ("income", "balance", "cashflow")):
        return None
    return out


def fetch_statements_many(tickers: list[str], workers: int = 4) -> dict[str, dict]:
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = list(pool.map(fetch_statements, tickers))
    return {t: r for t, r in zip(tickers, results) if r}
