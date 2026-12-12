from datetime import datetime

import numpy as np
import pandas as pd
import pytest

from src.market import analytics as an
from src.market.calendar import IST, is_session_open, quote_freshness, session_closed_for


def test_pct_change_formula_and_guards():
    assert an.pct_change(110, 100) == pytest.approx(10.0)
    assert an.pct_change(90, 100) == pytest.approx(-10.0)
    assert an.pct_change(100, 0) is None and an.pct_change(100, None) is None


def q(sym, ch, sector="IT", vol=100, val=1000):
    return {"symbol": sym, "changePct": ch, "sector": sector, "volume": vol, "tradedValue": val}


def test_movers_sorted_and_none_excluded():
    quotes = [q("A", 1.0), q("B", -3.0), q("C", 5.0), q("D", None)]
    gainers, losers = an.top_movers(quotes, 2)
    assert [x["symbol"] for x in gainers] == ["C", "A"]
    assert [x["symbol"] for x in losers] == ["B", "A"]


def test_breadth_counts_and_ratio():
    b = an.breadth([q("A", 1), q("B", -1), q("C", 0), q("D", 2), q("E", None)])
    assert (b["advances"], b["declines"], b["unchanged"], b["total"]) == (2, 1, 1, 4)
    assert b["adRatio"] == 2.0


def test_sector_performance_equal_weighted_with_index():
    quotes = [q("A", 2, "IT"), q("B", 4, "IT"), q("C", -1, "Banking")]
    idx = [{"symbol": "^CNXIT", "sector": "IT", "changePct": 2.5}]
    rows = an.sector_performance(quotes, idx)
    assert rows[0]["sector"] == "IT" and rows[0]["avgChangePct"] == pytest.approx(3.0)
    assert rows[0]["indexChangePct"] == 2.5 and rows[1]["indexSymbol"] is None


def test_drawdown_and_realized_vol():
    close = pd.Series([100, 120, 90, 130], index=pd.date_range("2024-01-01", periods=4))
    assert an.drawdown(close).tolist() == pytest.approx([0, 0, -25, 0])
    flat = pd.Series(np.full(30, 100.0), index=pd.date_range("2024-01-01", periods=30))
    assert an.realized_vol(flat) == pytest.approx(0.0)
    assert an.realized_vol(flat.iloc[:10]) is None


def test_period_returns_uses_last_bar_on_or_before_start():
    idx = pd.date_range("2021-01-01", "2024-12-31", freq="D")
    close = pd.Series(np.linspace(100, 200, len(idx)), index=idx)
    r = an.period_returns(close)
    one_year_ago = close.loc[:idx[-1] - pd.Timedelta(days=365)].iloc[-1]
    assert r["1Y"]["returnPct"] == pytest.approx((200 / one_year_ago - 1) * 100)
    assert r["1Y"]["annualizedPct"] == pytest.approx(r["1Y"]["returnPct"])
    assert r["1M"]["annualizedPct"] is None
    assert r["5Y"]["returnPct"] is None  # history shorter than 5 calendar years → no fake number
    assert r["MAX"]["returnPct"] == pytest.approx(100.0)


def ist(y, m, d, hh, mm):
    return datetime(y, m, d, hh, mm, tzinfo=IST)


def test_session_and_freshness_labels():
    assert is_session_open(ist(2026, 12, 11, 10, 0))          # Friday 10:00
    assert not is_session_open(ist(2026, 12, 12, 10, 0))      # Saturday
    assert not is_session_open(ist(2026, 12, 11, 16, 0))      # after close
    assert quote_freshness(ist(2026, 12, 11, 10, 0), ist(2026, 12, 11, 10, 20)) == "DELAYED"
    assert quote_freshness(ist(2026, 12, 11, 15, 29), ist(2026, 12, 11, 18, 0)) == "EOD"
    assert quote_freshness(ist(2026, 12, 10, 15, 29), ist(2026, 12, 11, 10, 0)) == "EOD"  # stale/holiday
    assert session_closed_for(ist(2026, 12, 11, 0, 0).date(), ist(2026, 12, 11, 15, 45))
    assert not session_closed_for(ist(2026, 12, 11, 0, 0).date(), ist(2026, 12, 11, 15, 0))


def test_price_breaks_flags_demerger_style_drop_only():
    idx = pd.date_range("2025-10-08", periods=6, freq="B")
    close = pd.Series([681.5, 681.1, 679.0, 660.8, 395.5, 390.9], index=idx)
    breaks = an.price_breaks(close)
    assert breaks == [{"date": "2025-10-14", "changePct": round((395.5 / 660.8 - 1) * 100, 2)}]
    assert an.price_breaks(close.iloc[:4]) == []


def test_price_ranges_windows_dates_and_short_history():
    idx = pd.date_range("2025-01-01", periods=400, freq="D")
    high = pd.Series(range(100, 500), index=idx, dtype=float)
    low = high - 5
    low.iloc[10] = 1.0                                   # all-time low, more than a year ago
    r = an.price_ranges(high, low)
    assert r["1W"]["high"] == 499 and r["1W"]["highDate"] == idx[-1].date().isoformat()
    assert r["52W"]["low"] == high.loc[idx[-1] - pd.Timedelta(days=365):].min() - 5
    assert r["ALL"]["low"] == 1.0 and r["ALL"]["lowDate"] == idx[10].date().isoformat()
    assert r["3Y"] is None and r["5Y"] is None           # longer than the history: not estimated
