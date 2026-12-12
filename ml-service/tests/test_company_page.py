"""Company-page building blocks: statement tables, quarters, TTM, holders, pros/cons, FQ transparency,
BRSR general disclosures. Synthetic numbers only."""
from datetime import date

import pandas as pd
import pytest

from src.esg.brsr_xbrl import _Year, extract_profile
from src.fundamentals.analysis import pros_and_cons, sector_medians
from src.fundamentals.presentation import annual_tables, balance_sheet, holders_snapshot, profit_and_loss, ttm
from src.fundamentals.quality import financial_quality
from src.fundamentals.statements import extract_quarters

RAW = {
    "revenue": 1000, "totalExpenses": 850, "interestExpense": -20, "pretaxIncome": 170, "taxProvision": 42.5,
    "netIncome": 120, "sharesOutstanding": 10, "dividendsPaid": -40, "depreciation": 30,
    "totalAssets": 2000, "equity": 900, "commonStock": 50, "totalDebt": 300, "totalLiabilities": 1000,
    "netPPE": 800, "cwip": 100, "intangibles": 50, "investments": 200, "equityInvestments": 50,
    "operatingCashFlow": 170, "capex": -60, "investingCashFlow": -90, "financingCashFlow": -50, "changeInCash": 30,
    "receivables": 100, "inventory": 80, "accountsPayable": 60, "costOfRevenue": 600,
    "currentAssets": 500, "currentLiabilities": 300,
}


def test_pl_adds_up_by_construction():
    pl = profit_and_loss(RAW, financial=False)
    assert pl["operatingProfit"] == 150 and pl["opm"] == pytest.approx(0.15)
    assert pl["interest"] == 20                                   # sign normalised
    assert pl["otherIncome"] == pytest.approx(40)                 # PBT − OP + interest
    assert pl["operatingProfit"] + pl["otherIncome"] - pl["interest"] == pl["pbt"]
    assert pl["taxPct"] == pytest.approx(0.25)
    assert pl["eps"] == 12 and pl["dividendPayout"] == pytest.approx(40 / 120)


def test_pl_for_lenders_uses_interest_layout():
    pl = profit_and_loss({"interestIncome": 500, "interestExpense": -300, "revenue": 260, "pretaxIncome": 100,
                          "taxProvision": 25, "netIncome": 75, "sharesOutstanding": 5}, financial=True)
    assert pl["layout"] == "financial"
    assert pl["netInterestIncome"] == 200 and pl["costsAndProvisions"] == 160
    assert "sales" not in pl


def test_balance_sheet_balances_and_takes_cwip_out_of_fixed_assets():
    bs = balance_sheet(RAW)
    assert bs["reserves"] == 850 and bs["otherLiabilities"] == 700
    assert bs["fixedAssets"] == 800 - 100 + 50                    # Net PPE includes CWIP
    assert bs["investments"] == 250
    assert bs["fixedAssets"] + bs["cwip"] + bs["investments"] + bs["otherAssets"] == bs["total"]


def test_missing_lines_stay_missing():
    pl = profit_and_loss({"revenue": 100}, financial=False)
    assert pl["operatingProfit"] is None and pl["otherIncome"] is None and pl["taxPct"] is None
    assert balance_sheet({})["otherAssets"] is None


def test_annual_tables_cash_flow_and_efficiency():
    t = annual_tables(RAW, financial=False)
    assert t["cf"]["ebitda"] == 180 and t["cf"]["cfoToEbitda"] == pytest.approx(170 / 180)
    assert t["cf"]["freeCashFlow"] == 110 and t["cf"]["capex"] == 60
    e = t["efficiency"]
    assert e["debtorDays"] == pytest.approx(36.5)
    assert e["cashConversionCycle"] == pytest.approx(36.5 + 80 / 600 * 365 - 60 / 600 * 365)
    assert all(v is None for v in annual_tables(RAW, financial=True)["efficiency"].values())


def _q(y, m, d, sales):
    return {"periodEnd": date(y, m, d), "pl": {"layout": "standard", "sales": sales, "expenses": sales * 0.8,
            "operatingProfit": sales * 0.2, "otherIncome": 1, "interest": 1, "pbt": sales * 0.2, "netProfit": sales * 0.15,
            "eps": 1.5}}


def test_ttm_needs_four_consecutive_quarters():
    qs = [_q(2026, 9, 30, 100), _q(2026, 6, 30, 90), _q(2026, 3, 31, 80), _q(2025, 12, 31, 70), _q(2025, 9, 30, 60)]
    t = ttm(qs, financial=False)
    assert t["sales"] == 340 and t["eps"] == 6 and t["from"] == "2025-12-31" and t["to"] == "2026-09-30"
    assert t["opm"] == pytest.approx(0.2)
    gap = [qs[0], qs[1], qs[2], qs[4], _q(2025, 6, 30, 50)]       # Dec 2025 missing
    assert ttm(gap, financial=False) is None
    assert ttm(qs[:3], financial=False) is None


def test_extract_quarters_takes_shares_from_nearest_earlier_balance_sheet():
    cols = [pd.Timestamp("2026-09-30"), pd.Timestamp("2026-06-30"), pd.Timestamp("2026-03-31")]
    income = pd.DataFrame({c: {"Total Revenue": 100.0, "Pretax Income": 20.0, "Net Income Common Stockholders": 15.0}
                           for c in cols})
    balance = pd.DataFrame({pd.Timestamp("2026-03-31"): {"Ordinary Shares Number": 10.0},
                            pd.Timestamp("2026-09-30"): {"Ordinary Shares Number": 12.0}})
    qs = extract_quarters(income, balance)
    assert [q["periodEnd"] for q in qs] == [date(2026, 9, 30), date(2026, 6, 30), date(2026, 3, 31)]
    assert [q["raw"]["sharesOutstanding"] for q in qs] == [12.0, 10.0, 10.0]
    assert extract_quarters(None, None) == []


def test_holders_snapshot():
    frame = pd.DataFrame({"Value": [0.52, 0.28, 0.6, 900.0, float("nan")]},
                         index=["insidersPercentHeld", "institutionsPercentHeld", "institutionsFloatPercentHeld",
                                "institutionsCount", "unknownRow"])
    assert holders_snapshot(frame) == {"insidersPct": 0.52, "institutionsPct": 0.28,
                                       "institutionsFloatPct": 0.6, "institutionsCount": 900.0}
    assert holders_snapshot(pd.DataFrame()) is None and holders_snapshot(None) is None


def _year(roe, roce=0.2, payout=0.4, cfo=100, ebitda=100, **latest):
    return {"ratios": {"roe": roe, "roce": roce, **latest},
            "tables": {"pl": {"dividendPayout": payout}, "cf": {"operating": cfo, "ebitda": ebitda}}}


def test_pros_and_cons_rules_and_transparency():
    years = [_year(0.25, debtToEquity=0.05, revenueCagr3y=0.15, netIncomeCagr3y=-0.02, interestCover=10), _year(0.22), _year(0.2)]
    out = pros_and_cons(years, financial=False, pe=30, sector_pe_median=15, sector="Energy")
    pros = {p["key"] for p in out["pros"]}
    cons = {c["key"] for c in out["cons"]}
    assert pros == {"roe", "roce", "debt", "cash", "salesGrowth", "dividend"}
    assert cons == {"profitGrowth", "valuation"}
    item = next(p for p in out["pros"] if p["key"] == "roe")
    assert item["value"] == pytest.approx(0.2233, abs=1e-3) and item["threshold"] == 0.18 and "≥ 18%" in item["rule"]
    assert out["rulesVersion"] == "pc-v1.0"


def test_pros_and_cons_skip_debt_rules_for_lenders_and_middle_values():
    years = [_year(0.14, debtToEquity=8, interestCover=1.2), _year(0.14), _year(0.14)]
    out = pros_and_cons(years, financial=True, pe=None, sector_pe_median=None, sector="Banking")
    keys = {i["key"] for i in out["pros"] + out["cons"]}
    assert not keys & {"debt", "interestCover", "roce", "cash", "roe", "valuation"}


def test_sector_medians_need_enough_positive_values():
    vals = {"A": 10, "B": 20, "C": 30, "D": -5, "E": 12}
    sectors = {"A": "X", "B": "X", "C": "X", "D": "Y", "E": "Y"}
    assert sector_medians(vals, sectors) == {"X": 20}


def test_financial_quality_explains_every_input():
    rows = [{"symbol": f"A{i}", "sector": "A",
             "values": {"roe": 0.05 * i, "debtToEquity": 2 - 0.2 * i, "pe": 40 - 2 * i}} for i in range(1, 8)]
    fq = financial_quality(rows)["A7"]
    roe = fq["inputs"]["roe"]
    assert roe["peerGroup"] == "sector:A" and roe["peerCount"] == 7 and roe["peerMedian"] == pytest.approx(0.2)
    assert roe["z"] > 0 and roe["higherIsBetter"] is True
    de = fq["inputs"]["debtToEquity"]
    assert de["higherIsBetter"] is False and de["z"] > 0        # least debt = better, so positive
    assert sum(fq["weights"].values()) == pytest.approx(1)
    assert fq["score"] == pytest.approx(__import__("statistics").NormalDist().cdf(fq["combinedZ"]) * 100, abs=0.1)


def _fact(element, value, dims=None, start="2025-04-01", end="2026-03-31"):
    return {"element": element, "value": value, "dims": dims or {}, "start": start, "end": end}


def test_brsr_profile_extraction():
    act = "DetailsOfBusinessActivitiesAccountingForNinetyPercentOfTheTurnoverAxis"
    grp = "HoldingSubsidiaryAssociateCompaniesAndJointVenturesAxis"
    facts = [
        _fact("DescriptionOfMainActivity", "Manufacturing", {act: "Row2"}),
        _fact("PercentageOfTotalTurnoverForBusinessActivities", "0.3", {act: "Row2"}),
        _fact("DescriptionOfMainActivity", "Trade", {act: "Row1"}),
        _fact("PercentageOfTotalTurnoverForBusinessActivities", "0.7", {act: "Row1"}),
        _fact("NameOfTheHoldingOrSubsidiaryAssociateCompaniesOrJointVentures", "Sub Ltd", {grp: "Row1"}),
        _fact("CategoryOfCompany", "Subsidiary", {grp: "Row1"}),
        _fact("PercentageOfSharesHeldByListedEntity", "1", {grp: "Row1"}),
        _fact("NumberOfLocations", "12", {"LocationAxis": "PlantMember", "GeographicalAxis": "NationalMember"}, start=None),
        _fact("NumberOfLocations", "3", {"LocationAxis": "OfficeMember", "GeographicalAxis": "InternationalMember"}, start=None),
        _fact("ValueOfSharesPaidUp", "5000000000"),
        _fact("NameOfStockExchangeWhereTheCompanyIsListed", "NSE"),
        _fact("NameOfStockExchangeWhereTheCompanyIsListed", "BSE"),
        _fact("NameOfStockExchangeWhereTheCompanyIsListed", "NSE", end="2025-03-31", start="2024-04-01"),
    ]
    filing = {"facts": facts}
    p = extract_profile(filing, _Year(filing, "2025-04-01", "2026-03-31"))
    assert [a["activity"] for a in p["activities"]] == ["Trade", "Manufacturing"]   # filing order
    assert p["activities"][0]["shareOfTurnover"] == pytest.approx(0.7)
    assert p["group"] == [{"name": "Sub Ltd", "category": "Subsidiary", "shareHeld": 1}]
    assert p["locations"] == {"plantsIndia": 12, "officesAbroad": 3}
    assert p["paidUpCapitalCr"] == pytest.approx(500)
    assert p["exchanges"] == ["BSE", "NSE"]
    assert p["products"] == [] and p["csr"] == {"projects": 0, "beneficiaries": None}
