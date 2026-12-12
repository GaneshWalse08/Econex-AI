import numpy as np
import pandas as pd
import pytest

from src.features import technical as ta

idx = lambda n: pd.date_range("2024-01-01", periods=n, freq="B")  # noqa: E731


def s(values):
    return pd.Series(values, index=idx(len(values)), dtype=float)


def test_sma_hand_computed_and_no_lookahead():
    out = ta.sma(s([1, 2, 3, 4, 5]), 3)
    assert out.isna().tolist()[:2] == [True, True]
    assert out.iloc[2:].tolist() == [2.0, 3.0, 4.0]


def test_ema_seeded_with_sma_then_recursive():
    # n=3 → alpha=0.5. Seed = mean(1,2,3)=2; next = 0.5*4 + 0.5*2 = 3; next = 0.5*5 + 0.5*3 = 4
    out = ta.ema(s([1, 2, 3, 4, 5]), 3)
    assert np.isnan(out.iloc[1])
    assert out.iloc[2:].tolist() == [2.0, 3.0, 4.0]


def test_rsi_hand_computed_wilder_n3():
    # deltas: +2, -1, +2, -1 ; first avg over 3 deltas: gain=(2+0+2)/3=4/3, loss=(0+1+0)/3=1/3
    # RSI_3 = 100 - 100/(1+4) = 80. Next: gain=(4/3*2+0)/3=8/9, loss=(1/3*2+1)/3=5/9 → RS=1.6 → 61.538...
    out = ta.rsi(s([10, 12, 11, 13, 12]), 3)
    assert out.iloc[3] == pytest.approx(80.0)
    assert out.iloc[4] == pytest.approx(100 - 100 / (1 + 1.6))


def test_rsi_all_gains_is_100_and_bounded():
    assert ta.rsi(s(range(1, 30)), 14).dropna().eq(100).all()
    rng = np.random.default_rng(0)
    r = ta.rsi(s(100 + rng.normal(0, 1, 300).cumsum()), 14).dropna()
    assert r.between(0, 100).all()


def test_macd_zero_for_constant_series_and_hist_identity():
    m = ta.macd(s([50.0] * 60))
    assert m.dropna().abs().max().max() == pytest.approx(0.0)
    rng = np.random.default_rng(1)
    m2 = ta.macd(s(100 + rng.normal(0, 1, 200).cumsum())).dropna()
    assert np.allclose(m2["hist"], m2["macd"] - m2["signal"])


def test_bollinger_population_std():
    b = ta.bollinger(s([1, 2, 3, 4, 5]), n=5, k=2)
    sd = np.std([1, 2, 3, 4, 5])  # population std (ddof=0) = sqrt(2)
    assert b["bbMid"].iloc[-1] == 3
    assert b["bbUpper"].iloc[-1] == pytest.approx(3 + 2 * sd)
    assert b["bbLower"].iloc[-1] == pytest.approx(3 - 2 * sd)


def test_atr_true_range_uses_previous_close_gaps():
    high, low, close = s([10, 12, 15]), s([9, 10, 13]), s([9.5, 11, 14])
    tr = ta.true_range(high, low, close)
    # bar1: max(12-10, |12-9.5|, |10-9.5|) = 2.5 ; bar2: max(2, |15-11|=4, |13-11|=2) = 4
    assert tr.tolist() == [1.0, 2.5, 4.0]
    assert ta.atr(high, low, close, 3).iloc[2] == pytest.approx((1 + 2.5 + 4) / 3)


def test_crossovers_detect_cross_up_and_down():
    fast, slow = s([1, 2, 3, 2, 1]), s([2, 2, 2, 2, 2])
    assert ta.crossovers(fast, slow).tolist() == [0, 0, 1, 0, -1]


def test_compute_indicators_columns_and_warmup():
    n = 260
    rng = np.random.default_rng(2)
    close = 100 + rng.normal(0, 1, n).cumsum()
    df = pd.DataFrame({"open": close, "high": close + 1, "low": close - 1, "close": close, "volume": 1000.0}, index=idx(n))
    out = ta.compute_indicators(df)
    assert {"sma20", "sma200", "ema12", "rsi14", "macd", "signal", "hist", "bbUpper", "atr14", "volSma20"} <= set(out)
    assert out["sma200"].iloc[:199].isna().all() and out["sma200"].iloc[199:].notna().all()


def test_support_resistance_levels_bracket_last_close():
    close = s([10, 12, 15, 12, 10, 8, 10, 12, 14, 12, 11, 12, 12])
    sr = ta.support_resistance(close + 0.5, close - 0.5, close, window=2, lookback=13)
    assert all(level > close.iloc[-1] for level in sr["resistance"])
    assert all(level < close.iloc[-1] for level in sr["support"])


def test_momentum_rate_of_change_hand_computed():
    s = pd.Series([100.0, 102, 104, 110, 99], index=pd.date_range("2024-01-01", periods=5))
    m = ta.momentum(s, 3)
    assert m.iloc[:3].isna().all()  # no look-ahead, no back-fill
    assert m.iloc[3] == pytest.approx(10.0)  # 110 / 100 − 1
    assert m.iloc[4] == pytest.approx((99 / 102 - 1) * 100)
