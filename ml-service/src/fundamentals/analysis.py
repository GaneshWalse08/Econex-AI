"""Pros and cons: fixed, published rules applied to the company's own numbers.

Deterministic and fully transparent: every item carries the rule that produced it, the company's
value and the threshold, so a reader can check it. No language model writes or changes these
numbers. Thresholds are documented research choices (rules version below), not investment advice,
and a "con" is a point to look into, not a verdict.
"""
from __future__ import annotations

from statistics import median

RULES_VERSION = "pc-v1.0"


def _pct(x: float) -> str:
    return f"{x * 100:.1f}%"


def _avg(values: list) -> tuple[float | None, int]:
    vals = [v for v in values if v is not None]
    return (sum(vals) / len(vals), len(vals)) if len(vals) >= 2 else (None, len(vals))


def _item(kind, key, text, rule, value, threshold):
    return {"kind": kind, "key": key, "text": text, "rule": rule, "value": value, "threshold": threshold}


def pros_and_cons(years: list[dict], financial: bool, pe: float | None, sector_pe_median: float | None,
                  sector: str | None) -> dict:
    """years: annual docs newest first, each with `ratios` and `tables`."""
    pros, cons = [], []
    recent = years[:3]
    latest = years[0]["ratios"] if years else {}

    roe, n = _avg([y["ratios"].get("roe") for y in recent])
    if roe is not None:
        if roe >= 0.18:
            pros.append(_item("pro", "roe", f"Good return on equity: {_pct(roe)} on average over the last {n} years.",
                              "Average ROE of the last 3 years ≥ 18%", roe, 0.18))
        elif roe < 0.10:
            cons.append(_item("con", "roe", f"Low return on equity: {_pct(roe)} on average over the last {n} years.",
                              "Average ROE of the last 3 years < 10%", roe, 0.10))

    if not financial:
        roce, n = _avg([y["ratios"].get("roce") for y in recent])
        if roce is not None:
            if roce >= 0.18:
                pros.append(_item("pro", "roce", f"Earns well on the capital it uses: ROCE {_pct(roce)} on average over {n} years.",
                                  "Average ROCE of the last 3 years ≥ 18%", roce, 0.18))
            elif roce < 0.10:
                cons.append(_item("con", "roce", f"Earns little on the capital it uses: ROCE {_pct(roce)} on average over {n} years.",
                                  "Average ROCE of the last 3 years < 10%", roce, 0.10))
        de = latest.get("debtToEquity")
        if de is not None:
            if de <= 0.1:
                pros.append(_item("pro", "debt", f"Almost debt-free: borrowings are {de:.2f}× shareholders’ money.",
                                  "Debt ÷ equity ≤ 0.1 (latest year)", de, 0.1))
            elif de > 1:
                cons.append(_item("con", "debt", f"High borrowing: debt is {de:.2f}× shareholders’ money.",
                                  "Debt ÷ equity > 1 (latest year)", de, 1))
        cover = latest.get("interestCover")
        if cover is not None and cover < 3:
            cons.append(_item("con", "interestCover", f"Profit covers interest only {cover:.1f} times.",
                              "EBIT ÷ interest < 3 (latest year)", cover, 3))
        pairs = [(y["tables"]["cf"]["operating"], y["tables"]["cf"]["ebitda"]) for y in years
                 if y["tables"]["cf"].get("operating") is not None and (y["tables"]["cf"].get("ebitda") or 0) > 0]
        if len(pairs) >= 3:
            conv = sum(o for o, _ in pairs) / sum(e for _, e in pairs)
            if conv >= 0.9:
                pros.append(_item("pro", "cash", f"Profits turn into cash: operating cash flow was {_pct(conv)} of operating profit before depreciation over {len(pairs)} years.",
                                  "Operating cash flow ÷ EBITDA ≥ 90% (all years shown)", conv, 0.9))
            elif conv < 0.5:
                cons.append(_item("con", "cash", f"Weak cash generation: operating cash flow was only {_pct(conv)} of operating profit before depreciation over {len(pairs)} years.",
                                  "Operating cash flow ÷ EBITDA < 50% (all years shown)", conv, 0.5))

    sales = latest.get("revenueCagr3y")
    if sales is not None:
        if sales >= 0.12:
            pros.append(_item("pro", "salesGrowth", f"Sales grew {_pct(sales)} a year over the last 3 years.",
                              "3-year sales growth (CAGR) ≥ 12% a year", sales, 0.12))
        elif sales < 0.05:
            cons.append(_item("con", "salesGrowth", f"Slow sales growth: {_pct(sales)} a year over the last 3 years.",
                              "3-year sales growth (CAGR) < 5% a year", sales, 0.05))
    profit = latest.get("netIncomeCagr3y")
    if profit is not None:
        if profit >= 0.15:
            pros.append(_item("pro", "profitGrowth", f"Profit grew {_pct(profit)} a year over the last 3 years.",
                              "3-year profit growth (CAGR) ≥ 15% a year", profit, 0.15))
        elif profit < 0:
            cons.append(_item("con", "profitGrowth", f"Profit has fallen {_pct(-profit)} a year over the last 3 years.",
                              "3-year profit growth (CAGR) below 0", profit, 0))

    payout, n = _avg([y["tables"]["pl"].get("dividendPayout") for y in recent])
    if payout is not None:
        if payout >= 0.30:
            pros.append(_item("pro", "dividend", f"Shares its profit: {_pct(payout)} paid out as dividends on average over {n} years.",
                              "Average dividend payout of the last 3 years ≥ 30%", payout, 0.30))
        elif payout < 0.15:
            cons.append(_item("con", "dividend", f"Low dividend payout: {_pct(payout)} of profit on average over {n} years.",
                              "Average dividend payout of the last 3 years < 15%", payout, 0.15))

    if pe is not None and sector_pe_median:
        rel = pe / sector_pe_median
        if rel <= 0.7:
            pros.append(_item("pro", "valuation", f"Priced lower than its sector: P/E {pe:.1f} vs the {sector} median of {sector_pe_median:.1f}.",
                              "P/E ≤ 0.7 × sector median P/E", rel, 0.7))
        elif rel >= 1.5:
            cons.append(_item("con", "valuation", f"Priced higher than its sector: P/E {pe:.1f} vs the {sector} median of {sector_pe_median:.1f}.",
                              "P/E ≥ 1.5 × sector median P/E", rel, 1.5))

    return {"pros": pros, "cons": cons, "rulesVersion": RULES_VERSION}


def sector_medians(values: dict[str, float | None], sectors: dict[str, str], min_peers: int = 3) -> dict[str, float]:
    """{sector: median of positive values} for sectors with at least `min_peers` values."""
    by: dict[str, list[float]] = {}
    for sym, v in values.items():
        if v is not None and v > 0:
            by.setdefault(sectors[sym], []).append(v)
    return {s: median(v) for s, v in by.items() if len(v) >= min_peers}
