"""ESG engine tests. All numbers are synthetic test fixtures, not company data."""
from datetime import date

import pytest

from src.esg import brsr_xbrl, ingest
from src.esg.pipeline import match_symbol, reporting_cycle, resolve_revenue
from src.esg.metrics import consistency_checks, derive_indicators, load_methodology, to_canonical
from src.esg.reliability import assess, freshness_score, headcount_floor_checks, unit_outliers
from src.esg.scoring import indicator_scores, score_year

M = load_methodology()
FULL_RAW = {"revenueCr": 1000, "scope1Emissions": 600, "scope2Emissions": 400, "energyTotal": 50_000,
            "energyRenewable": 10_000, "waterWithdrawal": 20_000, "wasteGenerated": 500, "wasteRecovered": 250,
            "employeesTotal": 10_000, "employeesWomen": 2_500, "ltifr": 0.5, "fatalities": 1, "turnoverRate": 12,
            "boardSize": 10, "womenDirectors": 2, "finesPenalties": 0, "dataBreaches": 0, "corruptionActions": 0}


def test_methodology_weights_are_valid():
    assert M["version"] == "esg-v1.1"
    assert sum(M["pillarWeights"].values()) == pytest.approx(1)


def test_unit_conversion_and_rejection():
    assert to_canonical("energyTotal", 1000, "MWh", M) == pytest.approx(3600)
    assert to_canonical("revenueCr", 500, "₹ lakh", M) == pytest.approx(5)
    assert to_canonical("waterWithdrawal", 2, "megalitres", M) == pytest.approx(2000)
    with pytest.raises(ValueError):
        to_canonical("energyTotal", 1, "tonnes", M)  # wrong dimension
    with pytest.raises(ValueError):
        to_canonical("energyTotal", 1, "furlongs", M)
    with pytest.raises(ValueError):
        to_canonical("notAField", 1, None, M)


def test_derive_indicators():
    ind = derive_indicators(FULL_RAW)
    assert ind["ghgIntensity"] == pytest.approx(1.0)
    assert ind["renewableShare"] == pytest.approx(20)
    assert ind["womenWorkforceShare"] == pytest.approx(25)
    assert ind["fatalityRate"] == pytest.approx(1.0)
    assert ind["womenDirectorShare"] == pytest.approx(20)
    assert ind["corruptionActions"] == 0
    assert ind["finesPenalties"] == 0  # a disclosed zero is a value


def test_missing_raw_stays_missing():
    ind = derive_indicators({**FULL_RAW, "scope2Emissions": None, "revenueCr": None})
    assert ind["ghgIntensity"] is None and ind["energyIntensity"] is None
    assert ind["renewableShare"] == pytest.approx(20)


def test_consistency_checks_catch_part_bigger_than_whole():
    applied, issues = consistency_checks({**FULL_RAW, "womenDirectors": 12})
    assert applied > 0 and any("Women directors" in i for i in issues)
    assert consistency_checks(FULL_RAW)[1] == []


def _co(sym, sector, scale, **override):
    raw = {k: v * scale if k in ("scope1Emissions", "scope2Emissions", "energyTotal") else v for k, v in FULL_RAW.items()}
    raw.update(override)
    return {"symbol": sym, "sector": sector, "indicators": derive_indicators(raw), "raw": raw, "assurance": "limited"}


def test_lower_is_better_direction_and_sector_peers():
    cos = [_co(f"S{i}", "Steel", 1 + i) for i in range(6)] + [_co("T0", "Tech", 0.1), _co("T1", "Tech", 0.2)]
    scores, groups = indicator_scores(cos, M)
    ghg = scores["ghgIntensity"]
    assert ghg["S0"] > ghg["S5"]  # less emissions per crore = better
    assert groups["ghgIntensity"]["S0"] == "sector:Steel" and groups["ghgIntensity"]["T0"] == "universe"


def test_missing_is_not_zero_and_completeness_is_weighted():
    cos = [_co(f"C{i}", "X", 1 + i) for i in range(6)]
    cos.append(_co("GAP", "X", 1, scope1Emissions=None, energyTotal=None, energyRenewable=None, waterWithdrawal=None))
    out = score_year(cos, M)
    gap = out["GAP"]
    assert "ghgIntensity" in gap["missingIndicators"]
    # E indicators missing: ghg .25 + energy .15 + renewable .20 + water .15 = .75 → completeness .25
    assert gap["pillars"]["E"]["completeness"] == pytest.approx(0.25)
    assert gap["pillars"]["E"]["raw"] is not None  # scored on what WAS disclosed
    # shrinkage pulls the adjusted pillar toward the peer median
    from statistics import median
    raw, adj = gap["pillars"]["E"]["raw"], gap["pillars"]["E"]["adjusted"]
    med = median(o["pillars"]["E"]["raw"] for o in out.values())
    assert adj == pytest.approx(0.25 * raw + 0.75 * med, abs=0.11)  # stored values are rounded to 0.1


def test_low_disclosure_is_not_rated():
    cos = [_co(f"C{i}", "X", 1 + i) for i in range(6)]
    sparse = {k: None for k in FULL_RAW}
    sparse.update({"boardSize": 10, "womenDirectors": 3})
    cos.append({"symbol": "SPARSE", "sector": "X", "indicators": derive_indicators(sparse), "raw": sparse})
    out = score_year(cos, M)
    assert out["SPARSE"]["rated"] is False and out["SPARSE"]["esgScore"] is None
    assert "rank" not in out["SPARSE"]
    assert out["C0"]["rated"] and out["C0"]["rank"] >= 1 and 0 <= out["C0"]["esgScore"] <= 100


def test_flagged_unit_outlier_is_excluded_not_ranked_best():
    cos = [_co(f"C{i}", "X", 1 + i) for i in range(6)]
    odd = _co("ODD", "X", 1, waterWithdrawal=0.001)  # absurdly low: would be "best" if scored
    odd["excluded"] = ["waterIntensity"]
    out = score_year(cos + [odd], M)["ODD"]
    assert "waterIntensity" in out["excludedIndicators"] and "waterIntensity" not in out["missingIndicators"]
    assert all(d["key"] != "waterIntensity" for d in out["indicatorScores"])
    assert out["pillars"]["E"]["completeness"] == pytest.approx(0.85)


def test_headcount_floors_catch_impossible_values():
    floors = M["reliability"]["headcountFloors"]
    raw = {**FULL_RAW, "waterWithdrawal": 0.0}                 # 'not measured' filed as zero
    checked, failed = headcount_floor_checks(raw, derive_indicators(raw), floors)
    assert checked == 3 and [f for f, _, _ in failed] == ["waterWithdrawal"]
    raw = {**FULL_RAW, "energyTotal": 400, "energyRenewable": 0, "scope1Emissions": 20, "scope2Emissions": 60}
    failed = {f: keys for f, keys, _ in headcount_floor_checks(raw, derive_indicators(raw), floors)[1]}
    assert failed == {"energyTotal": ["energyIntensity"], "scope1And2": ["ghgIntensity"]}
    # near-zero emissions are possible on fully renewable power: not flagged
    raw = {**FULL_RAW, "energyRenewable": 50_000, "scope1Emissions": 10, "scope2Emissions": 0}
    assert headcount_floor_checks(raw, derive_indicators(raw), floors) == (2, [])  # emissions check not applicable
    assert headcount_floor_checks({**FULL_RAW, "employeesTotal": None, "waterWithdrawal": 0}, {}, floors) == (0, [])
    c = {**_co("A", "X", 1, waterWithdrawal=0.0), "periodEnd": date(2025, 3, 31), "sourceType": "xbrl"}
    q = assess(c, M, date(2026, 1, 1), None, [], unit_checked=True)
    assert q["subScores"]["plausibility"] == pytest.approx(100 * 2 / 3, abs=0.06)  # 1 of 3 headcount checks failed
    assert q["excludedIndicators"] == ["waterIntensity"] and any(i["type"] == "implausible" for i in q["issues"])
    assert q["band"] == "Medium" and q["reliabilityScore"] <= 74  # cannot be "High" with an excluded item


def test_confidence_is_beside_the_score_not_inside_it():
    cos = [_co(f"C{i}", "X", 1 + i) for i in range(6)]
    fresh = score_year(cos, M, {c["symbol"]: 1.0 for c in cos})
    stale = score_year(cos, M, {c["symbol"]: 0.5 for c in cos})
    assert fresh["C0"]["esgScore"] == stale["C0"]["esgScore"]
    assert stale["C0"]["confidence"] < fresh["C0"]["confidence"]


def test_freshness_score_linear_between_12_and_36_months():
    assert freshness_score(date(2025, 3, 31), date(2026, 1, 31), 12, 36) == 100
    assert freshness_score(date(2023, 3, 31), date(2026, 4, 30), 12, 36) == 0
    assert freshness_score(date(2024, 3, 31), date(2026, 3, 31), 12, 36) == pytest.approx(50)


def test_unit_outlier_detection():
    cos = [_co(f"C{i}", "X", 1 + 0.1 * i) for i in range(8)] + [_co("ODD", "X", 3600)]
    assert "energyIntensity" in unit_outliers(cos, 3.5)["ODD"]
    assert "C0" not in unit_outliers(cos, 3.5)


def test_reliability_assessment():
    c = {**_co("A", "X", 1), "periodEnd": date(2025, 3, 31), "sourceType": "manual"}
    prev = {**c["raw"], "scope1Emissions": c["raw"]["scope1Emissions"] * 10}  # previous year's RAW values
    q = assess(c, M, date(2026, 1, 1), prev, [], unit_checked=True)
    assert q["subScores"]["completeness"] == 100
    assert q["subScores"]["assurance"] == 70
    assert q["subScores"]["plausibility"] < 100
    assert any(i["type"] == "jump" for i in q["issues"])
    assert q["band"] in ("High", "Medium", "Low")
    assert sum(i["type"] == "jump" for i in q["issues"]) == 1
    # a different revenue basis between years must not look like a jump: revenue itself is not compared
    q3 = assess(c, M, date(2026, 1, 1), {**c["raw"], "revenueCr": 50}, [], unit_checked=True)
    assert q3["subScores"]["plausibility"] == 100
    q2 = assess({**c, "extraIssues": [{"type": "period", "severity": "warning", "message": "18 months"}]},
                M, date(2026, 1, 1), None, None, unit_checked=False)
    assert any(i["type"] == "period" for i in q2["issues"])
    assert set(q2["notComputed"]) == {"unitConsistency"}  # headcount checks still give plausibility
    q4 = assess({**c, "raw": {**c["raw"], "employeesTotal": None}}, M, date(2026, 1, 1), None, None, unit_checked=False)
    assert set(q4["notComputed"]) == {"plausibility", "unitConsistency"}


def test_csv_template_roundtrip_and_validation():
    text = ingest.csv_template(M, "TCS", "FY25", "2025-03-31")
    recs, errs = ingest.parse_csv(text, M, {"TCS"})
    assert recs == {} and errs == []  # blank template = nothing disclosed yet
    rows = ("symbol,fiscalYear,periodEnd,field,value,unit,assurance,sourceFile,sourcePage,notes\n"
            "TCS,FY25,2025-03-31,energyTotal,\"1,000\",MWh,limited,brsr.pdf,41,\n"
            "TCS,FY25,2025-03-31,fatalities,0,count,,brsr.pdf,52,\n"
            "TCS,FY25,2025-03-31,energyTotal,5,GJ,,,,\n"
            "TCS,FY25,2025-03-31,waterWithdrawal,abc,kL,,,,\n"
            "TCS,FY25,2025-03-31,boardSize,10,tonnes,,,,\n"
            "XYZ,FY25,2025-03-31,boardSize,10,people,,,,\n")
    recs, errs = ingest.parse_csv(rows, M, {"TCS"})
    r = recs[("TCS", "FY25")]
    assert r["raw"]["energyTotal"] == pytest.approx(3600) and r["raw"]["fatalities"] == 0
    assert r["sources"]["energyTotal"]["page"] == "41" and r["assurance"] == "limited"
    assert len(errs) == 4  # duplicate, not a number, wrong unit, unknown symbol


XBRL = """<?xml version="1.0" encoding="UTF-8"?>
<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:xbrldi="http://xbrl.org/2006/xbrldi"
            xmlns:c="http://example.test/capmkt">
  <xbrli:context id="DCY"><xbrli:period><xbrli:startDate>2024-04-01</xbrli:startDate><xbrli:endDate>2025-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:context id="ICY"><xbrli:period><xbrli:instant>2025-03-31</xbrli:instant></xbrli:period></xbrli:context>
  <xbrli:context id="DPY"><xbrli:period><xbrli:startDate>2023-04-01</xbrli:startDate><xbrli:endDate>2024-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:context id="EmpF"><xbrli:entity><xbrli:segment>
    <xbrldi:explicitMember dimension="c:GenderAxis">c:FemaleMember</xbrldi:explicitMember>
    <xbrldi:explicitMember dimension="c:KindAxis">c:EmployeesMember</xbrldi:explicitMember></xbrli:segment></xbrli:entity>
    <xbrli:period><xbrli:instant>2025-03-31</xbrli:instant></xbrli:period></xbrli:context>
  <xbrli:context id="WrkF"><xbrli:entity><xbrli:segment>
    <xbrldi:explicitMember dimension="c:GenderAxis">c:FemaleMember</xbrldi:explicitMember>
    <xbrldi:explicitMember dimension="c:KindAxis">c:WorkersMember</xbrldi:explicitMember></xbrli:segment></xbrli:entity>
    <xbrli:period><xbrli:instant>2025-03-31</xbrli:instant></xbrli:period></xbrli:context>
  <xbrli:context id="EmpAll"><xbrli:entity><xbrli:segment>
    <xbrldi:explicitMember dimension="c:KindAxis">c:EmployeesMember</xbrldi:explicitMember></xbrli:segment></xbrli:entity>
    <xbrli:period><xbrli:startDate>2024-04-01</xbrli:startDate><xbrli:endDate>2025-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:context id="WrkAll"><xbrli:entity><xbrli:segment>
    <xbrldi:explicitMember dimension="c:KindAxis">c:WorkersMember</xbrldi:explicitMember></xbrli:segment></xbrli:entity>
    <xbrli:period><xbrli:startDate>2024-04-01</xbrli:startDate><xbrli:endDate>2025-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:context id="Fine1"><xbrli:entity><xbrli:segment>
    <xbrldi:typedMember dimension="c:PenaltyOrFineAxis"><c:d>1</c:d></xbrldi:typedMember></xbrli:segment></xbrli:entity>
    <xbrli:period><xbrli:startDate>2024-04-01</xbrli:startDate><xbrli:endDate>2025-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:context id="Fine2"><xbrli:entity><xbrli:segment>
    <xbrldi:typedMember dimension="c:PenaltyOrFineAxis"><c:d>2</c:d></xbrldi:typedMember></xbrli:segment></xbrli:entity>
    <xbrli:period><xbrli:startDate>2024-04-01</xbrli:startDate><xbrli:endDate>2025-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:unit id="INR"><xbrli:measure>iso4217:INR</xbrli:measure></xbrli:unit>
  <xbrli:unit id="MtCO2e"><xbrli:measure>c:MtCO2e</xbrli:measure></xbrli:unit>
  <xbrli:unit id="J"><xbrli:measure>c:J</xbrli:measure></xbrli:unit>
  <xbrli:unit id="pure"><xbrli:measure>xbrli:pure</xbrli:measure></xbrli:unit>
  <c:NSESymbol contextRef="DCY">tcs</c:NSESymbol>
  <c:NameOfTheCompany contextRef="DCY">Test Company Limited</c:NameOfTheCompany>
  <c:ReportingBoundary contextRef="DCY">Standalone</c:ReportingBoundary>
  <c:DateOfStartOfFinancialYear contextRef="DCY">2024-04-01</c:DateOfStartOfFinancialYear>
  <c:DateOfEndOfFinancialYear contextRef="DCY">2025-03-31</c:DateOfEndOfFinancialYear>
  <c:DateOfStartOfPreviousYear contextRef="DCY">2023-04-01</c:DateOfStartOfPreviousYear>
  <c:DateOfEndOfPreviousYear contextRef="DCY">2024-03-31</c:DateOfEndOfPreviousYear>
  <c:Turnover contextRef="DCY" unitRef="INR">50000000000</c:Turnover>
  <c:Turnover contextRef="DPY" unitRef="INR">40000000000</c:Turnover>
  <c:Scope1 contextRef="DCY" unitRef="MtCO2e">1200</c:Scope1>
  <c:Scope1 contextRef="DPY" unitRef="MtCO2e">1100</c:Scope1>
  <c:Energy contextRef="DCY" unitRef="J">999</c:Energy>
  <c:Headcount contextRef="EmpF" unitRef="pure">300</c:Headcount>
  <c:Headcount contextRef="WrkF" unitRef="pure">200</c:Headcount>
  <c:Ltifr contextRef="EmpAll" unitRef="pure">0.2</c:Ltifr>
  <c:Ltifr contextRef="WrkAll" unitRef="pure">0.9</c:Ltifr>
  <c:Fine contextRef="Fine1" unitRef="INR">250000</c:Fine>
  <c:Fine contextRef="Fine2" unitRef="INR">0</c:Fine>
  <c:Attrition contextRef="DCY" unitRef="pure">0.12</c:Attrition>
</xbrli:xbrl>"""

TEST_MAPPING = {
    "assurance": {"element": "AssuranceLevel"},
    "unitNotes": {"MtCO2e": {"as": "tCO2e", "why": "BRSR: metric tonnes"}, "J": {"reject": True, "why": "implausible"}},
    "fields": {
        "revenueCr": {"element": "Turnover", "verified": True, "currentYearOnly": True},
        "scope1Emissions": {"element": "Scope1", "verified": True},
        "energyTotal": {"element": "Energy", "verified": True},
        "employeesWomen": {"verified": True, "currentYearOnly": True, "sum": [
            {"element": "Headcount", "dims": {"GenderAxis": "FemaleMember", "KindAxis": "EmployeesMember"}},
            {"element": "Headcount", "dims": {"GenderAxis": "FemaleMember", "KindAxis": "WorkersMember"}}]},
        "ltifr": {"verified": True, "max": [{"element": "Ltifr", "dims": {"KindAxis": "EmployeesMember"}},
                                            {"element": "Ltifr", "dims": {"KindAxis": "WorkersMember"}}]},
        "finesPenalties": {"verified": True, "currentYearOnly": True,
                           "countRows": {"element": "Fine", "axis": "PenaltyOrFineAxis"}},
        "turnoverRate": {"element": "Attrition", "scale": 100, "verified": True},
        "dataBreaches": {"element": "Breaches", "verified": False},
    }}


def test_brsr_xbrl_extract(tmp_path):
    f = tmp_path / "filing.xml"
    f.write_text(XBRL, encoding="utf-8")
    x = brsr_xbrl.extract(f, TEST_MAPPING, M)
    assert x["identity"]["NSESymbol"] == "tcs" and x["periodEnd"] == date(2025, 3, 31) and x["periodMonths"] == 12
    raw = x["raw"]
    assert raw["revenueCr"] == pytest.approx(5000)          # ₹5,000 crore
    assert raw["scope1Emissions"] == pytest.approx(1200)    # MtCO2e in BRSR = metric tonnes, NOT megatonnes
    assert "energyTotal" not in raw and any("rejected" in p for p in x["problems"])  # unit J refused
    assert raw["employeesWomen"] == 500                     # dimensional facts summed, exact dims only
    assert raw["ltifr"] == pytest.approx(0.9)               # the higher of employees / workers
    assert raw["finesPenalties"] == 1                       # the zero-amount placeholder row is not counted
    assert raw["turnoverRate"] == pytest.approx(12)         # fraction → percent
    assert "dataBreaches" not in raw                        # unverified rule is never read
    assert x["previousRaw"] == {"scope1Emissions": pytest.approx(1100)}  # revenue is current-year only
    assert x["assurance"] == "none"                         # no assurance statement in the filing


def test_resolve_revenue_scale_rule():
    assert resolve_revenue(5000, 5e10, 4800)[0] == 5000
    # crore figure filed under a rupee tag: accepted only when the annual statements confirm it
    v, basis, issue = resolve_revenue(0.0136592, 136592, 150000)
    assert v == 136592 and "confirmed" in basis and issue
    v, basis, issue = resolve_revenue(0.0324931, 324931, 32000)  # 10× off: not trusted
    assert v == 32000 and "statements" in basis and issue
    assert resolve_revenue(0.01, 100000, None)[0] is None
    assert resolve_revenue(None, None, 900)[0] == 900


def test_reporting_cycle_groups_calendar_year_reporters_with_april_march():
    assert reporting_cycle(date(2026, 3, 31), "FY26") == "FY26"
    assert reporting_cycle(date(2025, 12, 31), "FY25") == "FY26"   # Jan–Dec 2025 filed in the FY26 cycle
    assert reporting_cycle(date(2025, 3, 31), "FY25") == "FY25"
    assert reporting_cycle(None, "FY24") == "FY24"


def test_match_symbol_uses_symbol_then_exact_name():
    names = {"TCS": "Tata Consultancy Services Limited", "VBL": "Varun Beverages Limited"}
    assert match_symbol({"NSESymbol": "tcs"}, names) == "TCS"
    assert match_symbol({"NameOfTheCompany": "VARUN BEVERAGES LTD."}, names) == "VBL"
    assert match_symbol({"NameOfTheCompany": "Varun Foods Limited"}, names) is None
    assert match_symbol({}, names) is None


def test_shipped_mapping_is_complete_and_verified():
    m = ingest.load_mapping()
    assert "independentDirectors" not in m["fields"] and "independentDirectors" in m["notAvailable"]
    raw_fields = set(M["rawFields"])
    assert set(m["fields"]) <= raw_fields
    for name, rule in m["fields"].items():
        assert rule["verified"] is True, name
        assert any(k in rule for k in ("element", "sum", "max", "countRows")), name
    assert m["unitNotes"]["MtCO2e"]["as"] == "tCO2e" and m["unitNotes"]["J"]["reject"] is True


def test_methodology_endpoint(client, auth):
    assert client.get("/ml/esg/methodology").status_code == 401
    body = client.get("/ml/esg/methodology", headers=auth).json()
    assert body["esg"]["version"] == "esg-v1.1" and body["financialQuality"]["weights"]["profitability"] == 0.35
