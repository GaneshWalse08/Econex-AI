"""Statement tables for the company page: P&L, balance sheet, cash flow, efficiency ratios, quarters.

Pure functions over the canonical raw fields of `statements.py` (rupees, or the reporting currency).
Every row is defined so that the table ADDS UP by construction, and each definition below is the
one shown to users next to the row (frontend content/statementRows.js). Where a provider line is
missing the row is None ("—"), never estimated.

Non-financial companies
  Sales               = operating revenue
  Expenses            = total expenses (includes depreciation)
  Operating profit    = Sales − Expenses                       (= operating income, after depreciation)
  OPM %               = Operating profit ÷ Sales
  Other income (net)  = Profit before tax − Operating profit + Interest   (everything else, e.g. treasury income)
  Interest            = interest expense
  Depreciation        = shown for information; already inside Expenses
  Profit before tax   = as reported            →  Operating profit + Other income − Interest = PBT
  Tax %               = Tax ÷ PBT
  Net profit          = profit attributable to the company's shareholders (after minority interest)
  EPS                 = Net profit ÷ shares outstanding

Banks, lenders, insurers (no "sales"; their raw material is money)
  Interest earned, Interest paid, Net interest income = earned − paid,
  Net revenue         = operating revenue (net interest income + fee and other income)
  Costs & provisions  = Net revenue − PBT
  then PBT, Tax %, Net profit, EPS as above.
"""
from __future__ import annotations


def _sub(a, b):
    return None if a is None or b is None else a - b


def _div(a, b):
    return None if a is None or b is None or b == 0 else a / b


def _days(part, whole):
    v = _div(part, whole)
    return None if v is None else v * 365


def profit_and_loss(r: dict, financial: bool) -> dict:
    pbt, tax, ni = r.get("pretaxIncome"), r.get("taxProvision"), r.get("netIncome")
    common = {
        "pbt": pbt,
        "taxPct": _div(tax, pbt) if pbt and pbt > 0 else None,
        "netProfit": ni,
        "eps": _div(ni, r.get("sharesOutstanding")),
        "dividendPayout": (_div(abs(r["dividendsPaid"]), ni) if r.get("dividendsPaid") and ni and ni > 0 else None),
    }
    if financial:
        earned, paid = r.get("interestIncome"), r.get("interestExpense")
        paid = abs(paid) if paid is not None else None
        net_rev = r.get("revenue")
        return {"layout": "financial", "interestEarned": earned, "interestPaid": paid,
                "netInterestIncome": _sub(earned, paid), "netRevenue": net_rev,
                "costsAndProvisions": _sub(net_rev, pbt), **common}
    sales = r.get("revenue")
    expenses = r.get("totalExpenses")
    op = _sub(sales, expenses)
    if op is None and r.get("operatingIncome") is not None and sales is not None:
        op, expenses = r["operatingIncome"], sales - r["operatingIncome"]
    interest = abs(r["interestExpense"]) if r.get("interestExpense") is not None else None
    other = None if pbt is None or op is None or interest is None else pbt - op + interest
    return {"layout": "standard", "sales": sales, "expenses": expenses, "operatingProfit": op,
            "opm": _div(op, sales), "otherIncome": other, "interest": interest,
            "depreciation": r.get("depreciation"), **common}


def balance_sheet(r: dict) -> dict:
    total = r.get("totalAssets")
    equity, capital = r.get("equity"), r.get("commonStock")
    debt = r.get("totalDebt")
    liabilities = r.get("totalLiabilities")
    cwip = r.get("cwip")
    ppe = r.get("netPPE")
    # Yahoo's Net PPE INCLUDES construction in progress, so it is taken out of fixed assets.
    fixed = None if ppe is None else ppe - (cwip or 0) + (r.get("intangibles") or 0)
    inv = None
    if r.get("investments") is not None or r.get("equityInvestments") is not None:
        inv = (r.get("investments") or 0) + (r.get("equityInvestments") or 0)
    known_assets = [v for v in (fixed, cwip, inv) if v is not None]
    return {
        "equityCapital": capital,
        "reserves": _sub(equity, capital),
        "minorityInterest": r.get("minorityInterest"),
        "borrowings": debt,
        "otherLiabilities": _sub(liabilities, debt),
        "total": total,
        "fixedAssets": fixed,
        "cwip": cwip,
        "investments": inv,
        "otherAssets": None if total is None or not known_assets else total - sum(known_assets),
    }


def cash_flow(r: dict, ebitda: float | None) -> dict:
    ocf = r.get("operatingCashFlow")
    fcf = r.get("freeCashFlow")
    if fcf is None and ocf is not None and r.get("capex") is not None:
        fcf = ocf - abs(r["capex"])
    return {
        "operating": ocf,
        "investing": r.get("investingCashFlow"),
        "financing": r.get("financingCashFlow"),
        "net": r.get("changeInCash"),
        "freeCashFlow": fcf,
        "capex": abs(r["capex"]) if r.get("capex") is not None else None,
        "ebitda": ebitda,
        "cfoToEbitda": _div(ocf, ebitda) if ebitda and ebitda > 0 else None,
    }


def efficiency(r: dict, financial: bool) -> dict:
    """Working-capital days. Not meaningful for banks, lenders and insurers (no stock, no trade credit)."""
    if financial:
        return {"debtorDays": None, "inventoryDays": None, "payableDays": None, "cashConversionCycle": None,
                "workingCapitalDays": None}
    sales, cogs = r.get("revenue"), r.get("costOfRevenue")
    d = _days(r.get("receivables"), sales)
    i = _days(r.get("inventory"), cogs)
    p = _days(r.get("accountsPayable"), cogs)
    wc = _sub(r.get("currentAssets"), r.get("currentLiabilities"))
    return {"debtorDays": d, "inventoryDays": i, "payableDays": p,
            "cashConversionCycle": None if None in (d, i, p) else d + i - p,
            "workingCapitalDays": _days(wc, sales)}


def annual_tables(r: dict, financial: bool) -> dict:
    pl = profit_and_loss(r, financial)
    ebitda = None
    if not financial and pl["operatingProfit"] is not None and pl["depreciation"] is not None:
        ebitda = pl["operatingProfit"] + pl["depreciation"]
    return {"pl": pl, "bs": balance_sheet(r), "cf": cash_flow(r, ebitda), "efficiency": efficiency(r, financial)}


FLOW_KEYS_STANDARD = ("sales", "expenses", "operatingProfit", "otherIncome", "interest", "pbt", "netProfit")
FLOW_KEYS_FINANCIAL = ("interestEarned", "interestPaid", "netInterestIncome", "netRevenue", "costsAndProvisions",
                       "pbt", "netProfit")


def _months_apart(a, b) -> int:
    return (a.year - b.year) * 12 + a.month - b.month


def ttm(quarters: list[dict], financial: bool) -> dict | None:
    """Trailing twelve months = the sum of the latest FOUR CONSECUTIVE quarters (each 3 months apart).
    None if the provider skipped a quarter: a gap would understate the year."""
    qs = sorted(quarters, key=lambda q: q["periodEnd"], reverse=True)[:4]
    if len(qs) < 4 or any(_months_apart(qs[i]["periodEnd"], qs[i + 1]["periodEnd"]) != 3 for i in range(3)):
        return None
    keys = FLOW_KEYS_FINANCIAL if financial else FLOW_KEYS_STANDARD
    out = {"layout": qs[0]["pl"]["layout"], "from": qs[-1]["periodEnd"].isoformat(), "to": qs[0]["periodEnd"].isoformat()}
    for k in keys:
        vals = [q["pl"].get(k) for q in qs]
        out[k] = None if any(v is None for v in vals) else sum(vals)
    if not financial:
        out["opm"] = _div(out["operatingProfit"], out["sales"])
    eps = [q["pl"].get("eps") for q in qs]
    out["eps"] = None if any(v is None for v in eps) else sum(eps)
    return out


HOLDER_ROWS = {"insidersPercentHeld": "insidersPct", "institutionsPercentHeld": "institutionsPct",
               "institutionsFloatPercentHeld": "institutionsFloatPct", "institutionsCount": "institutionsCount"}


def holders_snapshot(frame) -> dict | None:
    """Yahoo's major-holders table → {insidersPct, institutionsPct, institutionsFloatPct, institutionsCount}.
    Fractions (0.52 = 52%). Insiders roughly correspond to Indian 'promoters', but the definitions differ."""
    if frame is None or getattr(frame, "empty", True):
        return None
    out = {}
    col = frame.columns[0]
    for idx, key in HOLDER_ROWS.items():
        if idx in frame.index:
            try:
                v = float(frame.at[idx, col])
            except (TypeError, ValueError):
                continue
            if v == v:  # not NaN
                out[key] = v
    return out or None
