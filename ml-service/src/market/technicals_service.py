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


SMA_SPAN = {50: "about 2½ months", 200: "about 10 months"}


def describe_signals(close: float, row: pd.Series) -> list[dict]:
    """Beginner-friendly sentences for the latest indicator values. Descriptions only: never
    predictions or advice; conventional thresholds are called conventions."""
    out = []
    rsi = row.get("rsi14")
    if rsi is not None and not math.isnan(rsi):
        if rsi >= 70:
            state = "high (above 70): the price has risen very fast recently. That does not mean it must fall"
        elif rsi <= 30:
            state = "low (below 30): the price has fallen very fast recently. That does not mean it must rise"
        else:
            state = "normal (between 30 and 70): the price has not been rising or falling unusually fast"
        out.append({"indicator": "RSI (speed)", "value": _num(rsi), "text": f"RSI is {rsi:.1f} out of 100, which is {state}."})
    for n in (50, 200):
        v = row.get(f"sma{n}")
        if v is not None and not math.isnan(v):
            pos = "above" if close > v else "below"
            out.append({"indicator": f"{n}-day average", "value": _num(v),
                        "text": f"Today's price is {abs(close / v - 1) * 100:.1f}% {pos} its average price of the last {n} trading days "
                                f"({SMA_SPAN[n]}), which is ₹{v:,.2f}."})
    m, s = row.get("macd"), row.get("signal")
    if m is not None and s is not None and not (math.isnan(m) or math.isnan(s)):
        text = ("The price has recently been gaining speed upward (MACD line above its signal line)." if m > s
                else "The recent upward push has been fading (MACD line below its signal line).")
        out.append({"indicator": "MACD (momentum)", "value": _num(m), "text": text})
    r = row.get("roc20")
    if r is not None and not math.isnan(r):
        out.append({"indicator": "Momentum (20-day change)", "value": _num(r),
                    "text": f"The price is {abs(r):.1f}% {'higher' if r >= 0 else 'lower'} than 20 trading days ago "
                            "(about one month)."})
    up, lo = row.get("bbUpper"), row.get("bbLower")
    if up is not None and lo is not None and not (math.isnan(up) or math.isnan(lo)) and up > lo:
        pct_b = (close - lo) / (up - lo)
        if pct_b < 0:
            where = "just below the bottom of its recent normal range, which is unusual"
        elif pct_b > 1:
            where = "just above the top of its recent normal range, which is unusual"
        else:
            where = f"{pct_b * 100:.0f}% of the way from the bottom to the top of its recent normal range"
        out.append({"indicator": "Bollinger bands", "value": _num(pct_b),
                    "text": f"The price is {where} (₹{lo:,.2f} to ₹{up:,.2f})."})
    a = row.get("atr14")
    if a is not None and not math.isnan(a):
        out.append({"indicator": "ATR (daily move)", "value": _num(a),
                    "text": f"On a typical day the price moves about ₹{a:,.2f} between its high and low ({a / close * 100:.1f}% of the price)."})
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
            "rsi14", "roc20", "macd", "signal", "hist", "bbUpper", "bbMid", "bbLower", "atr14", "volSma20"]
    series = [{"date": d.date().isoformat(), **{c: _num(r[c]) for c in cols}, "drawdownPct": _num(dd.loc[d])}
              for d, r in visible.iterrows()]
    crosses = frame["cross50_200"]
    recent = crosses[crosses != 0].iloc[-3:]
    events = [{"date": d.date().isoformat(), "type": "golden_cross" if v > 0 else "death_cross",
               "text": f"the 50-day average price line moved {'above' if v > 0 else 'below'} the 200-day line "
                       f"(people read this as the trend {'improving' if v > 0 else 'weakening'})"} for d, v in recent.items()]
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
        "priceRanges": analytics.price_ranges(prices["high"], prices["low"]),
        "performance": analytics.period_returns(prices["adjClose"] if "adjClose" in prices else prices["close"]),
        "risk": {
            "realizedVol20dPct": analytics.realized_vol(prices["close"], 20),
            "atr14": _num(last["atr14"]),
            "atr14Pct": _num(last["atr14"] / close * 100) if close else None,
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
            "indicators": "SMA, EMA (SMA-seeded), RSI/ATR (Wilder smoothing), MACD(12,26,9), Bollinger(20, 2σ population), Momentum = 20-day rate of change, historical volatility = annualised std of daily log returns.",
            "drawdown": "Drawdown = close / running maximum close − 1, over the stored history.",
        },
    }


def visible_start(range_key: str, last_date: pd.Timestamp):
    from src.market.prices import RANGE_DAYS
    days = RANGE_DAYS[range_key]
    return None if days is None else last_date - timedelta(days=days)
