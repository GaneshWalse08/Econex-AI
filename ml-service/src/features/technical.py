"""Technical indicators implemented directly with pandas (no black-box TA library), so every
formula is visible and unit-tested. The SAME functions feed the UI (Phase 2) and the
news-impact model features (Module 7, Phase 5), so training and serving features never diverge.

All functions take pandas Series indexed by date and return Series aligned to that index.
Values are NaN until enough history exists (no look-ahead, no back-filling).
"""
import numpy as np
import pandas as pd


def sma(close: pd.Series, n: int) -> pd.Series:
    """Simple moving average: mean of the last n closes."""
    return close.rolling(n, min_periods=n).mean()


def ema(close: pd.Series, n: int) -> pd.Series:
    """Exponential moving average with alpha = 2/(n+1), seeded with the first n-bar SMA."""
    alpha = 2.0 / (n + 1)
    out = pd.Series(np.nan, index=close.index, dtype=float)
    values = close.to_numpy(dtype=float)
    valid = np.flatnonzero(~np.isnan(values))
    if len(valid) < n:
        return out
    start = valid[0] + n - 1
    prev = values[valid[0]:start + 1].mean()
    out.iloc[start] = prev
    for i in range(start + 1, len(values)):
        prev = alpha * values[i] + (1 - alpha) * prev
        out.iloc[i] = prev
    return out


def wilder_smooth(series: pd.Series, n: int) -> pd.Series:
    """Wilder's smoothing (RMA): first value = mean of first n, then prev + (x - prev)/n."""
    out = pd.Series(np.nan, index=series.index, dtype=float)
    values = series.to_numpy(dtype=float)
    valid = np.flatnonzero(~np.isnan(values))
    if len(valid) < n:
        return out
    start = valid[0] + n - 1
    prev = values[valid[0]:start + 1].mean()
    out.iloc[start] = prev
    for i in range(start + 1, len(values)):
        prev = prev + (values[i] - prev) / n
        out.iloc[i] = prev
    return out


def rsi(close: pd.Series, n: int = 14) -> pd.Series:
    """Relative Strength Index (Wilder). RSI = 100 - 100/(1 + avgGain/avgLoss)."""
    delta = close.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = wilder_smooth(gain, n)
    avg_loss = wilder_smooth(loss, n)
    rs = avg_gain / avg_loss
    out = 100 - 100 / (1 + rs)
    # avg_loss == 0 → RSI is 100 by definition (only gains in the window).
    out = out.where(avg_loss != 0, 100.0)
    return out.where(avg_gain.notna())


def momentum(close: pd.Series, n: int = 20) -> pd.Series:
    """Momentum as rate of change (%): close today vs close n trading days ago, (C_t / C_{t-n} − 1) × 100."""
    return (close / close.shift(n) - 1) * 100


def macd(close: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9) -> pd.DataFrame:
    """MACD line = EMA(fast) - EMA(slow); signal = EMA(signal) of MACD; histogram = MACD - signal."""
    line = ema(close, fast) - ema(close, slow)
    sig = ema(line, signal)
    return pd.DataFrame({"macd": line, "signal": sig, "hist": line - sig})


def bollinger(close: pd.Series, n: int = 20, k: float = 2.0) -> pd.DataFrame:
    """Bollinger Bands: SMA(n) ± k × population standard deviation over n bars."""
    mid = sma(close, n)
    sd = close.rolling(n, min_periods=n).std(ddof=0)
    return pd.DataFrame({"bbMid": mid, "bbUpper": mid + k * sd, "bbLower": mid - k * sd})


def true_range(high: pd.Series, low: pd.Series, close: pd.Series) -> pd.Series:
    prev_close = close.shift(1)
    tr = pd.concat([high - low, (high - prev_close).abs(), (low - prev_close).abs()], axis=1).max(axis=1)
    tr.iloc[0] = high.iloc[0] - low.iloc[0]
    return tr


def atr(high: pd.Series, low: pd.Series, close: pd.Series, n: int = 14) -> pd.Series:
    """Average True Range with Wilder smoothing."""
    return wilder_smooth(true_range(high, low, close), n)


def crossovers(fast: pd.Series, slow: pd.Series) -> pd.Series:
    """+1 where fast crosses above slow (golden-cross style), -1 where it crosses below, else 0.
    Touching (fast == slow) is not a cross: the previous side is carried forward until the
    lines actually separate on the other side."""
    side = np.sign(fast - slow).replace(0, np.nan).ffill()
    change = side.diff().fillna(0)
    return np.sign(change).astype(int)


def support_resistance(high: pd.Series, low: pd.Series, close: pd.Series, window: int = 5, lookback: int = 120,
                       max_levels: int = 3) -> dict:
    """Swing-point estimate: a bar is a swing high (low) if it is the max (min) of the
    surrounding `window` bars on each side. Returns the nearest levels above/below the last
    close within the lookback period. A heuristic, not a predictive signal."""
    h = high.iloc[-lookback:]
    lo = low.iloc[-lookback:]
    span = 2 * window + 1
    swing_highs = h[(h == h.rolling(span, center=True).max())].dropna()
    swing_lows = lo[(lo == lo.rolling(span, center=True).min())].dropna()
    last = float(close.iloc[-1])
    resistance = sorted({round(float(v), 2) for v in swing_highs if v > last})[:max_levels]
    support = sorted({round(float(v), 2) for v in swing_lows if v < last}, reverse=True)[:max_levels]
    return {"support": support, "resistance": resistance, "method": f"swing points, ±{window} bars, last {lookback} bars"}


def compute_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """df columns: open, high, low, close, volume (date index, ascending). Returns indicator frame."""
    close = df["close"]
    out = pd.DataFrame(index=df.index)
    for n in (20, 50, 100, 200):
        out[f"sma{n}"] = sma(close, n)
    out["ema12"] = ema(close, 12)
    out["ema26"] = ema(close, 26)
    out["rsi14"] = rsi(close, 14)
    out["roc20"] = momentum(close, 20)
    out = out.join(macd(close)).join(bollinger(close))
    out["atr14"] = atr(df["high"], df["low"], close, 14)
    out["volSma20"] = sma(df["volume"].astype(float), 20)
    out["cross50_200"] = crossovers(out["sma50"], out["sma200"])
    return out
