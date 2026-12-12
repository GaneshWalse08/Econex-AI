"""ESG engine tests. All numbers are synthetic test fixtures, not company data."""
from datetime import date

import pytest

from src.esg import ingest
from src.esg.metrics import consistency_checks, derive_indicators, load_methodology, to_canonical
from src.esg.reliability import assess, freshness_score, unit_outliers
from src.esg.scoring import indicator_scores, score_year

M = load_methodology()
FULL_RAW = {"revenueCr": 1000, "scope1Emissions": 600, "scope2Emissions": 400, "energyTotal": 50_000,
            "energyRenewable": 10_000, "waterWithdrawal": 20_000, "wasteGenerated": 500, "wasteRecovered": 250,
            "employeesTotal": 10_000, "employeesWomen": 2_500, "ltifr": 0.5, "fatalities": 1, "turnoverRate": 12,
            "boardSize": 10, "independentDirectors": 5, "womenDirectors": 2, "finesPenalties": 0, "dataBreaches": 0}


def test_methodology_weights_are_valid():
    assert M["version"] == "esg-v1.0"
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
    assert ind["independentDirectorShare"] == pytest.approx(50)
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
    sparse.update({"boardSize": 10, "independentDirectors": 6})
    cos.append({"symbol": "SPARSE", "sector": "X", "indicators": derive_indicators(sparse), "raw": sparse})
    out = score_year(cos, M)
    assert out["SPARSE"]["rated"] is False and out["SPARSE"]["esgScore"] is None
    assert "rank" not in out["SPARSE"]
    assert out["C0"]["rated"] and out["C0"]["rank"] >= 1 and 0 <= out["C0"]["esgScore"] <= 100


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
    prev = {**c["indicators"], "ghgIntensity": c["indicators"]["ghgIntensity"] * 10}
    q = assess(c, M, date(2026, 1, 1), prev, [], unit_checked=True)
    assert q["subScores"]["completeness"] == 100
    assert q["subScores"]["assurance"] == 70
    assert q["subScores"]["plausibility"] < 100
    assert any(i["type"] == "jump" for i in q["issues"])
    assert q["band"] in ("High", "Medium", "Low")
    q2 = assess(c, M, date(2026, 1, 1), None, None, unit_checked=False)
    assert set(q2["notComputed"]) == {"plausibility", "unitConsistency"}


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


XBRL = """<?xml version="1.0"?>
<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:t="http://example.test/taxonomy">
  <xbrli:context id="CY"><xbrli:period><xbrli:startDate>2024-04-01</xbrli:startDate><xbrli:endDate>2025-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:context id="PY"><xbrli:period><xbrli:startDate>2023-04-01</xbrli:startDate><xbrli:endDate>2024-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:context id="CY_Plant"><xbrli:entity><xbrli:segment><x>1</x></xbrli:segment></xbrli:entity><xbrli:period><xbrli:endDate>2025-03-31</xbrli:endDate></xbrli:period></xbrli:context>
  <xbrli:unit id="GJ"><xbrli:measure>GJ</xbrli:measure></xbrli:unit>
  <t:TotalEnergy contextRef="CY" unitRef="GJ" decimals="0">1200</t:TotalEnergy>
  <t:TotalEnergy contextRef="PY" unitRef="GJ" decimals="0">1100</t:TotalEnergy>
  <t:TotalEnergy contextRef="CY_Plant" unitRef="GJ" decimals="0">300</t:TotalEnergy>
</xbrli:xbrl>"""


def test_xbrl_inspect_and_only_verified_mappings_are_read(tmp_path):
    f = tmp_path / "filing.xml"
    f.write_text(XBRL, encoding="utf-8")
    info = ingest.inspect_xbrl(f)
    assert len(info["facts"]) == 3 and info["contexts"]["CY_Plant"]["dimensional"]
    unverified = {"fields": {"energyTotal": {"element": "TotalEnergy", "unit": "GJ", "verified": False}}}
    rec, _ = ingest.xbrl_record(f, "TCS", "FY25", date(2025, 3, 31), unverified, M)
    assert rec["raw"] == {}
    verified = {"fields": {"energyTotal": {"element": "TotalEnergy", "unit": "GJ", "verified": True}}}
    rec, notes = ingest.xbrl_record(f, "TCS", "FY25", date(2025, 3, 31), verified, M)
    assert rec["raw"] == {"energyTotal": 1200} and notes == []  # current year, company-wide context only


def test_shipped_mapping_has_no_guessed_elements():
    m = ingest.load_mapping()
    assert all(v is None for v in m["fields"].values())


def test_methodology_endpoint(client, auth):
    assert client.get("/ml/esg/methodology").status_code == 401
    body = client.get("/ml/esg/methodology", headers=auth).json()
    assert body["esg"]["version"] == "esg-v1.0" and body["financialQuality"]["weights"]["profitability"] == 0.35
