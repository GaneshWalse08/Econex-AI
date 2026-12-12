"""Annual financial statements → per-fiscal-year raw fields and OUR OWN ratios.

Pure functions (unit-tested without network). Input is the three yfinance annual statement
frames (rows = line items, columns = period-end dates); output is one dict per fiscal year.

Why we recompute ratios instead of using the provider's: provider ratios mix trailing-12-month
and annual figures, use undocumented definitions, and have gaps. Our definitions are written
down here and in the methodology doc, so every number can be traced and reproduced.
"""
from __future__ import annotations

import math
from datetime import date

import pandas as pd

# Canonical field → candidate provider row names, first match wins (names differ by company type).
FIELD_MAP: dict[str, tuple[str, tuple[str, ...]]] = {
    "revenue": ("income", ("Total Revenue", "Operating Revenue")),
    "operatingIncome": ("income", ("Operating Income",)),
    "ebit": ("income", ("EBIT",)),
    "pretaxIncome": ("income", ("Pretax Income",)),
    "interestExpense": ("income", ("Interest Expense", "Interest Expense Non Operating")),
    "netIncome": ("income", ("Net Income Common Stockholders", "Net Income")),
    "dilutedEps": ("income", ("Diluted EPS", "Basic EPS")),
    "totalAssets": ("balance", ("Total Assets",)),
    "currentAssets": ("balance", ("Current Assets",)),
    "currentLiabilities": ("balance", ("Current Liabilities",)),
    "equity": ("balance", ("Stockholders Equity", "Common Stock Equity")),
    "totalDebt": ("balance", ("Total Debt",)),
    "cash": ("balance", ("Cash And Cash Equivalents", "Cash Cash Equivalents And Short Term Investments")),
    "sharesOutstanding": ("balance", ("Ordinary Shares Number", "Share Issued")),
    "operatingCashFlow": ("cashflow", ("Operating Cash Flow",)),
    "capex": ("cashflow", ("Capital Expenditure",)),
    "freeCashFlow": ("cashflow", ("Free Cash Flow",)),
    "dividendsPaid": ("cashflow", ("Cash Dividends Paid",)),
}

# For banks, NBFCs and insurers, customer deposits/policy liabilities make "debt", "current
# ratio", "capital employed" and "operating margin" meaningless; we do not show them.
FINANCIAL_SECTORS = {"Banking", "Financial Services", "Insurance"}
NOT_MEANINGFUL_FOR_FINANCIALS = ("roce", "debtToEquity", "currentRatio", "operatingMargin", "interestCover")


def _num(v) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else f


def fiscal_year_label(period_end: date) -> str:
    """Indian convention: the year ending 31 Mar 2026 is “FY26” (Apr 2025 – Mar 2026).
    Companies with other year-ends keep the label of the calendar year their year ends in."""
    return f"FY{str(period_end.year)[2:]}"


def extract_years(income: pd.DataFrame, balance: pd.DataFrame, cashflow: pd.DataFrame) -> list[dict]:
    """One dict per period end (newest first) with the canonical raw fields (rupees)."""
    frames = {"income": income, "balance": balance, "cashflow": cashflow}
    periods = sorted({c for f in frames.values() if f is not None and not f.empty for c in f.columns}, reverse=True)
    years = []
    for p in periods:
        raw = {}
        for field, (frame_name, candidates) in FIELD_MAP.items():
            frame = frames[frame_name]
            raw[field] = None
            if frame is None or frame.empty or p not in frame.columns:
                continue
            for row in candidates:
                if row in frame.index:
                    v = _num(frame.at[row, p])
                    if v is not None:
                        raw[field] = v
                        break
        if sum(v is not None for v in raw.values()) < 3:  # a period column with almost nothing in it
            continue
        pe = pd.Timestamp(p).date()
        years.append({"periodEnd": pe, "fiscalYear": fiscal_year_label(pe), "raw": raw})
    return years


def _div(a, b):
    return None if a is None or b is None or b == 0 else a / b


def _growth(cur, prev):
    """Simple growth; undefined when the base is zero or negative (growth from a loss is not a %)."""
    return None if cur is None or prev is None or prev <= 0 else cur / prev - 1


def _cagr(cur, base, years):
    return None if cur is None or base is None or base <= 0 or cur <= 0 else (cur / base) ** (1 / years) - 1


def compute_ratios(years: list[dict], sector: str | None = None) -> list[dict]:
    """Adds `ratios` (fractions: 0.15 = 15%) and `notMeaningful` to each fiscal-year dict.
    Averages use the prior year's balance when available (standard for return ratios)."""
    by_end = sorted(years, key=lambda y: y["periodEnd"])
    financial = sector in FINANCIAL_SECTORS
    out = []
    for i, y in enumerate(by_end):
        r = y["raw"]
        prev = by_end[i - 1]["raw"] if i >= 1 else {}
        base3 = by_end[i - 3]["raw"] if i >= 3 else {}
        ebit = r["ebit"]
        if ebit is None and r["pretaxIncome"] is not None and r["interestExpense"] is not None:
            ebit = r["pretaxIncome"] + abs(r["interestExpense"])
        eq_avg = (r["equity"] + prev["equity"]) / 2 if r["equity"] is not None and prev.get("equity") is not None else r["equity"]
        cap_employed = None if r["totalAssets"] is None or r["currentLiabilities"] is None else r["totalAssets"] - r["currentLiabilities"]
        fcf = r["freeCashFlow"]
        if fcf is None and r["operatingCashFlow"] is not None and r["capex"] is not None:
            fcf = r["operatingCashFlow"] - abs(r["capex"])
        ratios = {
            "roe": _div(r["netIncome"], eq_avg) if eq_avg and eq_avg > 0 else None,
            "roce": _div(ebit, cap_employed) if cap_employed and cap_employed > 0 else None,
            "operatingMargin": _div(r["operatingIncome"] if r["operatingIncome"] is not None else ebit, r["revenue"]),
            "netMargin": _div(r["netIncome"], r["revenue"]),
            "debtToEquity": _div(r["totalDebt"], r["equity"]) if r["equity"] and r["equity"] > 0 else None,
            "currentRatio": _div(r["currentAssets"], r["currentLiabilities"]),
            "interestCover": _div(ebit, abs(r["interestExpense"])) if r["interestExpense"] else None,
            "revenueGrowth": _growth(r["revenue"], prev.get("revenue")),
            "netIncomeGrowth": _growth(r["netIncome"], prev.get("netIncome")),
            "revenueCagr3y": _cagr(r["revenue"], base3.get("revenue"), 3),
            "netIncomeCagr3y": _cagr(r["netIncome"], base3.get("netIncome"), 3),
            "freeCashFlow": fcf,
            "dividendPayout": _div(abs(r["dividendsPaid"]), r["netIncome"]) if r["dividendsPaid"] and r["netIncome"] and r["netIncome"] > 0 else None,
        }
        not_meaningful = []
        if financial:
            for k in NOT_MEANINGFUL_FOR_FINANCIALS:
                ratios[k] = None
            not_meaningful = list(NOT_MEANINGFUL_FOR_FINANCIALS)
        flags = []
        if r["equity"] is not None and r["equity"] <= 0:
            flags.append("Negative or zero shareholders’ equity: ROE and debt/equity are not meaningful.")
        out.append({**y, "ebitUsed": ebit, "ratios": ratios, "notMeaningful": not_meaningful, "flags": flags})
    return sorted(out, key=lambda y: y["periodEnd"], reverse=True)
