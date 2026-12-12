"""Pure market analytics used by the ingestion pipeline and the stock endpoints.
Formulas follow docs/blueprint/10-math-financial-methodology.md."""
import math
from datetime import timedelta

import numpy as np
import pandas as pd

TRADING_DAYS = 252


def pct_change(last: float | None, prev: float | None) -> float | None:
    """Percentage Change = ((Latest - Previous Close) / Previous Close) × 100."""
    if last is None or prev is None or prev == 0 or any(map(_is_nan, (last, prev))):
        return None
    return (last - prev) / prev * 100.0


def _is_nan(x) -> bool:
    return isinstance(x, float) and math.isnan(x)


def breadth(quotes: list[dict]) -> dict:
    """Advances/declines over the quoted universe (not the whole exchange)."""
    changes = [q["changePct"] for q in quotes if q.get("changePct") is not None]
    adv = sum(1 for c in changes if c > 0)
    dec = sum(1 for c in changes if c < 0)
    unch = len(changes) - adv - dec
    return {"advances": adv, "declines": dec, "unchanged": unch, "total": len(changes),
            "adRatio": round(adv / dec, 3) if dec else None, "scope": "ECONEX universe"}


def top_movers(quotes: list[dict], n: int = 10) -> tuple[list[dict], list[dict]]:
    valid = [q for q in quotes if q.get("changePct") is not None]
    gainers = sorted(valid, key=lambda q: q["changePct"], reverse=True)[:n]
    losers = sorted(valid, key=lambda q: q["changePct"])[:n]
    return gainers, losers


def most_active(quotes: list[dict], key: str, n: int = 10) -> list[dict]:
    return sorted([q for q in quotes if q.get(key)], key=lambda q: q[key], reverse=True)[:n]


def sector_performance(quotes: list[dict], index_quotes: list[dict]) -> list[dict]:
    """Equal-weighted mean % change of universe members per sector, plus the official sector
    index change where one is mapped. Sorted best → worst."""
    by_sector: dict[str, list[float]] = {}
    for q in quotes:
        if q.get("changePct") is not None and q.get("sector"):
            by_sector.setdefault(q["sector"], []).append(q["changePct"])
    idx = {q["sector"]: q for q in index_quotes if q.get("sector")}
    rows = []
    for sector, ch in by_sector.items():
        row = {
            "sector": sector,
            "avgChangePct": float(np.mean(ch)),
            "advances": sum(1 for c in ch if c > 0),
            "declines": sum(1 for c in ch if c < 0),
            "count": len(ch),
            "indexSymbol": idx[sector]["symbol"] if sector in idx else None,
            "indexChangePct": idx[sector].get("changePct") if sector in idx else None,
        }
        rows.append(row)
    return sorted(rows, key=lambda r: r["avgChangePct"], reverse=True)


def realized_vol(close: pd.Series, window: int = 20) -> float | None:
    """Annualised realised volatility (%) of the last `window` daily log returns."""
    r = np.log(close / close.shift(1)).dropna().iloc[-window:]
    if len(r) < window:
        return None
    return float(r.std(ddof=1) * math.sqrt(TRADING_DAYS) * 100)


def drawdown(close: pd.Series) -> pd.Series:
    """Drawdown_t = P_t / max_{s<=t} P_s - 1 (as %)."""
    return (close / close.cummax() - 1) * 100


PERIODS = {"1W": 7, "1M": 30, "3M": 91, "6M": 182, "1Y": 365, "3Y": 3 * 365, "5Y": 5 * 365}


RANGE_WINDOWS = {"1W": 7, "1M": 30, "3M": 91, "6M": 182, "52W": 365, "3Y": 3 * 365, "5Y": 5 * 365}


def price_ranges(high: pd.Series, low: pd.Series) -> dict[str, dict]:
    """Lowest low and highest high (with the day each happened) over calendar look-back windows,
    plus "ALL" over the stored history. A window longer than the history is None, never estimated."""
    out: dict[str, dict | None] = {}
    if high.dropna().empty or low.dropna().empty:
        return out
    end = high.index[-1]
    first = high.index[0]

    def one(h: pd.Series, lo: pd.Series) -> dict:
        h, lo = h.dropna(), lo.dropna()
        return {"low": float(lo.min()), "lowDate": lo.idxmin().date().isoformat(),
                "high": float(h.max()), "highDate": h.idxmax().date().isoformat(),
                "from": h.index[0].date().isoformat()}

    for label, days in RANGE_WINDOWS.items():
        start = end - timedelta(days=days)
        out[label] = None if start < first else one(high.loc[start:], low.loc[start:])
    out["ALL"] = one(high, low)
    return out


def period_returns(close: pd.Series) -> dict[str, dict]:
    """Return over calendar look-back windows, using the last bar on/before the start date.
    For windows ≥ 1Y the annualised (CAGR) figure is added. Returns None if history is too short."""
    close = close.dropna()
    out: dict[str, dict] = {}
    if close.empty:
        return out
    end_date, end_px = close.index[-1], float(close.iloc[-1])
    for label, days in PERIODS.items():
        start = end_date - timedelta(days=days)
        prior = close.loc[:start]
        if prior.empty:
            out[label] = {"returnPct": None, "annualizedPct": None, "from": None}
            continue
        px = float(prior.iloc[-1])
        ret = (end_px / px - 1) * 100
        years = days / 365
        ann = ((end_px / px) ** (1 / years) - 1) * 100 if years >= 1 else None
        out[label] = {"returnPct": ret, "annualizedPct": ann, "from": prior.index[-1].date().isoformat()}
    first_date, first_px = close.index[0], float(close.iloc[0])
    years = (end_date - first_date).days / 365.25
    out["MAX"] = {
        "returnPct": (end_px / first_px - 1) * 100,
        "annualizedPct": ((end_px / first_px) ** (1 / years) - 1) * 100 if years >= 1 else None,
        "from": first_date.date().isoformat(),
    }
    return out


def price_breaks(close: pd.Series, threshold: float = 0.35) -> list[dict]:
    """Single-day moves of at least `threshold` (35% by default). For an Indian large/mid cap these are
    almost always unadjusted corporate actions (demerger record date, unflagged split) rather than
    genuine price moves, e.g. TMPV 2025-10-14 (Tata Motors demerger, −40%) and VEDL 2026-04-30
    (−65%). They are flagged, never silently "fixed", because the correct adjustment factor
    is not in the provider feed. Returns over a window containing a break are unreliable."""
    r = close.pct_change().dropna()
    hits = r[r.abs() >= threshold]
    return [{"date": d.date().isoformat(), "changePct": round(float(v) * 100, 2)} for d, v in hits.items()]
