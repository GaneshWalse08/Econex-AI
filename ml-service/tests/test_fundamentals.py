"""Unit tests for our own ratios and the Financial Quality score (synthetic, in-test data only)."""
from datetime import date

import pandas as pd
import pytest

from src.fundamentals.quality import financial_quality, ratio_z_scores, valuation_inputs
from src.fundamentals.statements import compute_ratios, extract_years, fiscal_year_label

P = [pd.Timestamp("2026-03-31"), pd.Timestamp("2025-03-31"), pd.Timestamp("2024-03-31"), pd.Timestamp("2023-03-31")]


def _frames():
    income = pd.DataFrame(
        {P[0]: [1331.0, 200.0, 150.0, 10.0, 100.0], P[1]: [1210.0, 180.0, 130.0, 10.0, 90.0],
         P[2]: [1100.0, 160.0, 120.0, 10.0, 80.0], P[3]: [1000.0, 150.0, 110.0, 10.0, 64.0]},
        index=["Operating Revenue", "Operating Income", "Pretax Income", "Interest Expense", "Net Income"])
    balance = pd.DataFrame(
        {P[0]: [2000.0, 600.0, 400.0, 550.0, 300.0], P[1]: [1800.0, 500.0, 350.0, 450.0, 300.0],
         P[2]: [1700.0, 500.0, 350.0, 400.0, 300.0], P[3]: [1600.0, 450.0, 300.0, 380.0, 300.0]},
        index=["Total Assets", "Current Assets", "Current Liabilities", "Stockholders Equity", "Total Debt"])
    cashflow = pd.DataFrame(
        {P[0]: [180.0, -60.0, -30.0], P[1]: [170.0, -50.0, -27.0], P[2]: [150.0, -40.0, -24.0], P[3]: [140.0, -40.0, -20.0]},
        index=["Operating Cash Flow", "Capital Expenditure", "Cash Dividends Paid"])
    return income, balance, cashflow


def test_fiscal_year_label_uses_year_of_period_end():
    assert fiscal_year_label(date(2026, 3, 31)) == "FY26"
    assert fiscal_year_label(date(2025, 12, 31)) == "FY25"


def test_extract_years_uses_fallback_rows_and_orders_newest_first():
    years = extract_years(*_frames())
    assert [y["fiscalYear"] for y in years] == ["FY26", "FY25", "FY24", "FY23"]
    assert years[0]["raw"]["revenue"] == 1331.0  # "Operating Revenue" fallback
    assert years[0]["raw"]["ebit"] is None  # not in the statement, never invented


def test_extract_years_skips_nearly_empty_period():
    income, balance, cashflow = _frames()
    income[pd.Timestamp("2022-03-31")] = [float("nan")] * 5
    assert len(extract_years(income, balance, cashflow)) == 4


def test_compute_ratios_definitions():
    latest = compute_ratios(extract_years(*_frames()), sector="Information Technology")[0]
    r = latest["ratios"]
    assert latest["ebitUsed"] == pytest.approx(160.0)  # pretax 150 + |interest| 10
    assert r["roe"] == pytest.approx(100 / 500)  # average equity (550+450)/2
    assert r["roce"] == pytest.approx(160 / (2000 - 400))
    assert r["operatingMargin"] == pytest.approx(200 / 1331)
    assert r["debtToEquity"] == pytest.approx(300 / 550)
    assert r["currentRatio"] == pytest.approx(1.5)
    assert r["interestCover"] == pytest.approx(16.0)
    assert r["revenueGrowth"] == pytest.approx(1331 / 1210 - 1)
    assert r["revenueCagr3y"] == pytest.approx(0.10, abs=1e-9)  # 1000 → 1331 over 3 years
    assert r["netIncomeCagr3y"] == pytest.approx((100 / 64) ** (1 / 3) - 1)
    assert r["freeCashFlow"] == pytest.approx(120.0)  # OCF − |capex|
    assert r["dividendPayout"] == pytest.approx(0.30)


def test_oldest_year_has_no_growth_and_no_cagr():
    oldest = compute_ratios(extract_years(*_frames()))[-1]["ratios"]
    assert oldest["revenueGrowth"] is None and oldest["revenueCagr3y"] is None


def test_financial_sector_ratios_not_meaningful():
    latest = compute_ratios(extract_years(*_frames()), sector="Banking")[0]
    assert latest["ratios"]["debtToEquity"] is None and latest["ratios"]["roce"] is None
    assert "currentRatio" in latest["notMeaningful"]
    assert latest["ratios"]["roe"] is not None


def test_growth_from_a_loss_is_undefined_and_negative_equity_flagged():
    income, balance, cashflow = _frames()
    income.at["Net Income", P[1]] = -20.0
    balance.at["Stockholders Equity", P[0]] = -5.0
    latest = compute_ratios(extract_years(income, balance, cashflow))[0]
    assert latest["ratios"]["netIncomeGrowth"] is None
    assert latest["ratios"]["debtToEquity"] is None
    assert latest["flags"]


def _rows(n, sector="A", **fixed):
    return [{"symbol": f"{sector}{i}", "sector": sector,
             "values": {"roe": 0.05 * i, "roce": 0.04 * i, "operatingMargin": 0.03 * i, "debtToEquity": 2 - 0.2 * i,
                        "currentRatio": 1 + 0.1 * i, "interestCover": 2 + i, "revenueCagr3y": 0.02 * i,
                        "netIncomeCagr3y": 0.03 * i, "pe": 40 - 2 * i, "pb": 8 - 0.5 * i, **fixed}} for i in range(1, n + 1)]


def test_z_scores_use_sector_when_enough_peers_else_universe():
    rows = _rows(6, "A") + _rows(2, "B")
    z, groups = ratio_z_scores(rows, "roe")
    assert groups["A1"] == "sector:A" and groups["B1"] == "universe"
    assert sum(z[f"A{i}"] for i in range(1, 7)) == pytest.approx(0, abs=1e-9)


def test_financial_quality_orders_better_companies_higher_and_is_bounded():
    fq = financial_quality(_rows(8))
    scores = [fq[f"A{i}"]["score"] for i in range(1, 9)]
    assert scores == sorted(scores)
    assert all(0 <= s <= 100 for s in scores)
    assert fq["A8"]["componentsMissing"] == []


def test_missing_component_is_dropped_not_zero():
    rows = _rows(8)
    for r in rows:
        r["values"]["pe"] = r["values"]["pb"] = None
    fq = financial_quality(rows)
    assert fq["A8"]["componentsMissing"] == ["valuation"]
    assert "pe" not in fq["A8"]["used"]


def test_company_with_no_ratios_has_no_score():
    rows = _rows(6) + [{"symbol": "X", "sector": "A", "values": {}}]
    assert financial_quality(rows)["X"]["score"] is None


def test_valuation_inputs_need_positive_earnings_and_equity():
    assert valuation_inputs(1000, 50, 200) == {"pe": 20, "pb": 5}
    assert valuation_inputs(1000, -5, 0) == {"pe": None, "pb": None}
    assert valuation_inputs(None, 50, 200) == {"pe": None, "pb": None}
