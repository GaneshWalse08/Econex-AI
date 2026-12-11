"""Assembles the technical-analysis payload for one stock (indicators + performance +
plain-language signals). Signals describe the CURRENT state of each indicator using standard
textbook thresholds; they are descriptions, not predictions or recommendations."""
import math
from datetime import timedelta

import pandas as pd

from src.features import technical as ta
from src.market import analytics


def _num(v):
    if v is None:
        return None
    f = float(v)
    return None if math.isnan(f) or math.isinf(f) else round(f, 4)


def describe_signals(close: float, row: pd.Series) -> list[dict]:
    out = []
    rsi = row.get("rsi14")
    if rsi is not None and not math.isnan(rsi):
        state = "overbought zone (≥70)" if rsi >= 70 else "oversold zone (≤30)" if rsi <= 30 else "neutral range (30–70)"
        out.append({"indicator": "RSI(14)", "value": _num(rsi),
                    "text": f"RSI is {rsi:.1f}, in the {state}. Textbook reading only; strong trends can stay overbought or oversold for long periods."})
    for n in (50, 200):
        v = row.get(f"sma{n}")
        if v is not None and not math.isnan(v):
            pos = "above" if close > v else "below"
            out.append({"indicator": f"SMA{n}", "value": _num(v),
                        "text": f"Price is {pos} its {n}-day average ({abs(close / v - 1) * 100:.1f}% {pos})."})
    m, s = row.get("macd"), row.get("signal")
    if m is not None and s is not None and not (math.isnan(m) or math.isnan(s)):
        rel = "above" if m > s else "below"
        out.append({"indicator": "MACD(12,26,9)", "value": _num(m),
                    "text": f"MACD line is {rel} its signal line, i.e. short-term momentum is {'stronger' if m > s else 'weaker'} than its recent average."})
    up, lo = row.get("bbUpper"), row.get("bbLower")
    if up is not None and lo is not None and not (math.isnan(up) or math.isnan(lo)) and up > lo:
        pct_b = (close - lo) / (up - lo)
        out.append({"indicator": "Bollinger %B", "value": _num(pct_b),
                    "text": f"Price sits at {pct_b * 100:.0f}% of the 20-day Bollinger band width (0% = lower band, 100% = upper band)."})
    a = row.get("atr14")
    if a is not None and not math.isnan(a):
        out.append({"indicator": "ATR(14)", "value": _num(a),
                    "text": f"Average daily range over 14 sessions is ₹{a:,.2f} ({a / close * 100:.1f}% of price)."})
    return out


def build_technicals(prices: pd.DataFrame, visible_from) -> dict:
    """prices: full stored history (or a warm-up window). visible_from: start of the requested range."""
    ind = ta.compute_indicators(prices)
    frame = prices.join(ind)
    dd = analytics.drawdown(prices["close"])
    visible = frame if visible_from is None else frame.loc[pd.Timestamp(visible_from).tz_localize(None):]
    last = frame.iloc[-1]
    close = float(last["close"])

    cols = ["open", "high", "low", "close", "volume", "sma20", "sma50", "sma100", "sma200", "ema12", "ema26",
            "rsi14", "macd", "signal", "hist", "bbUpper", "bbMid", "bbLower", "atr14", "volSma20"]
    series = [{"date": d.date().isoformat(), **{c: _num(r[c]) for c in cols}, "drawdownPct": _num(dd.loc[d])}
              for d, r in visible.iterrows()]
    crosses = frame["cross50_200"]
    recent = crosses[crosses != 0].iloc[-3:]
    events = [{"date": d.date().isoformat(), "type": "golden_cross" if v > 0 else "death_cross",
               "text": f"50-day SMA crossed {'above' if v > 0 else 'below'} the 200-day SMA"} for d, v in recent.items()]
    window = prices.iloc[-252:]
    breaks = analytics.price_breaks(prices["close"])
    return {
        "asOf": prices.index[-1].date().isoformat(),
        "lastClose": close,
        "series": series,
        "latest": {c: _num(last[c]) for c in cols if c not in ("open", "high", "low", "volume")},
        "signals": describe_signals(close, last),
        "crossEvents": events,
        "supportResistance": ta.support_resistance(prices["high"], prices["low"], prices["close"]),
        "performance": analytics.period_returns(prices["adjClose"] if "adjClose" in prices else prices["close"]),
        "risk": {
            "realizedVol20dPct": analytics.realized_vol(prices["close"], 20),
            "realizedVol1yPct": analytics.realized_vol(prices["close"], min(252, len(prices) - 1)) if len(prices) > 30 else None,
            "maxDrawdown1yPct": _num(analytics.drawdown(window["close"]).min()) if len(window) else None,
            "currentDrawdownPct": _num(dd.iloc[-1]),
            "high52w": _num(window["high"].max()) if len(window) else None,
            "low52w": _num(window["low"].min()) if len(window) else None,
        },
        "dataQuality": {
            "priceBreaks": breaks,
            "warning": (f"{len(breaks)} single-day move(s) of 35% or more in the stored history "
                        f"(latest {breaks[-1]['date']}, {breaks[-1]['changePct']:+.1f}%). These are usually "
                        "corporate actions (demerger/split) that the provider has not adjusted, so returns, "
                        "drawdowns and indicators spanning that date may be distorted.") if breaks else None,
        },
        "methodology": {
            "returns": "Period returns use Yahoo adjusted close (dividends/splits adjusted). Windows ≥1Y also show CAGR.",
            "indicators": "SMA, EMA (SMA-seeded), RSI/ATR (Wilder smoothing), MACD(12,26,9), Bollinger(20, 2σ population).",
            "drawdown": "Drawdown = close / running maximum close − 1, over the stored history.",
        },
    }


def visible_start(range_key: str, last_date: pd.Timestamp):
    from src.market.prices import RANGE_DAYS
    days = RANGE_DAYS[range_key]
    return None if days is None else last_date - timedelta(days=days)
