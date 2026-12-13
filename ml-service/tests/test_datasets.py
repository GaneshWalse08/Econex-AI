"""External dataset pipeline: robots rules, units, validation, mapping, greenwashing task separation,
download safety (no overwrite, truncation refused). Offline: no network calls."""
import csv
import gzip
import io
from pathlib import Path

import pytest

from src.datasets import fetch, reports, robots, units
from src.datasets.companies import CompanyMap, norm_name
from src.datasets.processors import greenwashing, phddata

ZENODO = """User-agent: *
Disallow: /api
Allow: /api/records/*/files
Disallow: /api/records/*/files-archive
Crawl-delay: 10
"""


def test_robots_longest_match_and_wildcards():
    r = robots.parse(ZENODO, "research-data-client/1.0")
    assert r.allowed("/api/records/1/files/x.csv/content")
    assert not r.allowed("/api/records/1")
    assert not r.allowed("/api/records/1/files-archive")
    assert r.allowed("/records/1")
    assert r.crawl_delay == 10


def test_robots_disallow_whole_backend():
    r = robots.parse("User-agent: *\nDisallow: /radar/ajax\nUser-agent: *\nDisallow: /radar-backend/\n", "x/1")
    assert not r.allowed("/radar-backend/archives/a/versions/1/content")
    assert r.allowed("/radar/en/dataset/a")


@pytest.mark.parametrize("field,texts,key,status", [
    ("energyTotal", ("50,48,100 kWh",), "kwh", "ok"),
    ("energyTotal", ("807,833", "", "Total electricity consumption (A)", "From renewable sources (in GJ)"), "gj", "ok"),
    ("scope1Emissions", ("75,813", "Metric tonnes of CO2 equivalent"), "tco2e", "ok"),
    ("scope1Emissions", ("700", "MtCO2e"), None, "ambiguous"),
    ("scope1Emissions", ("4.2", "million tonnes of CO2e"), "megatonnes co2e", "ok"),
    ("waterWithdrawal", ("1,90,119 kilolitres",), "kl", "ok"),
    ("waterWithdrawal", ("12", "ML"), None, "ambiguous"),
    ("energyTotal", ("12345",), None, "not_found"),
])
def test_unit_resolution(field, texts, key, status):
    _, k, s = units.resolve(field, *texts)
    assert (k, s) == (key, status)


def test_unit_conversion_uses_methodology_factors():
    assert units.to_canonical("energyTotal", 1000, "mwh") == pytest.approx(3600)
    with pytest.raises(ValueError):
        units.to_canonical("energyTotal", 1, "kl")


def test_parse_value_indian_grouping_and_markers():
    assert phddata.parse_value("12,55,719*") == 1255719
    assert phddata.parse_value("70,547.00") == 70547
    assert phddata.parse_value("Nil") is None
    assert phddata.parse_value("-") is None


def test_validation_verdicts():
    assert phddata.validate(100.5, 100)[0] == "confirmed"
    assert phddata.validate(104, 100)[0] == "close"
    assert phddata.validate(100000, 100)[0] == "scale_mismatch"
    assert phddata.validate(250, 100)[0] == "conflict"
    assert phddata.validate(None, 100)[0] == "unverifiable"
    assert phddata.validate(5, None)[0] == "unverifiable"


def _cmap():
    m = CompanyMap(["TCS", "LTM"], {"TCS": "IT", "LTM": "IT"})
    m.cin["L22210MH1995PLC084781"] = "TCS"
    m.names[norm_name("Tata Consultancy Services Limited")] = "TCS"
    return m


def test_company_matching_order_and_no_fuzzy():
    m = _cmap()
    assert m.match(cin="l22210mh1995plc084781", symbol="WRONG") == ("TCS", "cin")
    assert m.match(symbol="LTIM") == ("LTM", "symbol")  # known NSE rename
    assert m.match(name="Tata Consultancy Services Ltd") == ("TCS", "name")
    assert m.match(name="Tata Consultancy") == (None, None)


def _p6(tmp_path: Path) -> Path:
    rows = [
        {"symbol": "TCS", "fy": "2024-2025", "pdf_page": "5", "table_no": "1", "row_no": "1", "c1": "Parameter", "c2": "Unit", "c3": "FY25"},
        {"symbol": "TCS", "fy": "2024-2025", "pdf_page": "5", "table_no": "1", "row_no": "2",
         "c1": "Total Scope 1 emissions", "c2": "tCO2e", "c3": "1,000"},
        {"symbol": "TCS", "fy": "2024-2025", "pdf_page": "9", "table_no": "4", "row_no": "2",
         "c1": "Total Scope 1 emissions", "c2": "tCO2e", "c3": "1,200"},
        {"symbol": "TCS", "fy": "2023-2024", "pdf_page": "5", "table_no": "1", "row_no": "3",
         "c1": "Total volume of water withdrawal", "c2": "", "c3": "500"},
        {"symbol": "OTHER", "fy": "2024-2025", "pdf_page": "1", "table_no": "1", "row_no": "2",
         "c1": "Total energy consumption (A+B+C)", "c2": "900 GJ"},
    ]
    fields = ["symbol", "fy", "section", "indicator_type", "pdf_page", "table_no", "row_no"] + [f"c{i}" for i in range(1, 16)] + ["method", "qc"]
    p = tmp_path / "brsr_P6.csv.gz"
    with gzip.open(p, "wt", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=fields)
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in fields})
    return p


def test_phddata_facts_validation_duplicates_and_missing_units(tmp_path):
    ref = {("TCS", "FY25"): {"scope1Emissions": 1000.0, "basis": "prior_year_column", "boundary": "Standalone"}}
    rows, stats = phddata.esg_facts(_p6(tmp_path), None, _cmap(), ref)
    by = {(r["sourceSymbol"], r["fiscalYear"], r["field"]): r for r in rows}
    s1 = by[("TCS", "FY25", "scope1Emissions")]
    assert s1["value"] == 1000 and s1["unit"] == "tCO2e" and s1["validation"] == "confirmed"
    assert s1["pdfPage"] == "5" and s1["duplicateCandidates"] == 1 and s1["duplicatesDisagree"] is True
    water = by[("TCS", "FY24", "waterWithdrawal")]
    assert water["value"] is None and water["unitStatus"] == "not_found"  # unknown unit: never converted
    assert water["valueAsPrinted"] == "500" and water["validation"] == "unverifiable"
    other = by[("OTHER", "FY25", "energyTotal")]
    assert other["symbol"] is None  # not in the universe: kept unmatched, not guessed
    assert stats["matchedToUniverse"] == 2


def _write_csv(path: Path, header: list[str], rows: list[list]) -> Path:
    with open(path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(header)
        w.writerows(rows)
    return path


def test_greenwashing_tasks_stay_separate(tmp_path):
    gc = _write_csv(tmp_path / "green_claims.csv", ["", "id", "tweet", "username", "domain", "label_multi", "label_binary"],
                    [[0, "1", "We use 96% natural ingredients", "brand", "cosmetics", "explicit_claim", "green_claim"],
                     [1, "2", "New mask out now", "brand", "cosmetics", "not_green", "not_green"]])
    em = _write_csv(tmp_path / "emerald_data.csv", ["unique_id", "claim", "gold_label", "company", "justification"],
                    [["0", "Zero-waste flight", "greenwashing", "Delta", "no evidence"],
                     ["1", "", "not_greenwashing", "X", ""]])
    rows = greenwashing.green_claims({"green_claims.csv": gc}, "CC BY 4.0") + greenwashing.emerald({"emerald_data.csv": em}, "CC BY 4.0")
    tasks = {r["task"] for r in rows}
    assert tasks == {"environmental_claim_detection", "green_claim_type", "greenwashing_classification"}
    claim = [r for r in rows if r["task"] == "environmental_claim_detection"]
    assert {r["label"] for r in claim} == {"1", "0"} and all("greenwashing" not in r["label"] for r in claim)
    gw = [r for r in rows if r["task"] == "greenwashing_classification"]
    assert len(gw) == 1 and gw[0]["labelAsPublished"] == "greenwashing"  # unlabeled/empty row dropped
    out = greenwashing.write_tasks(rows, tmp_path / "out")
    assert out["environmental_claim_detection"]["notGreenwashing"] is True
    assert (tmp_path / "out" / "label_definitions.json").exists()


def test_text_dedupe_marks_label_conflicts():
    rows = [{"task": "t", "text": "Green  Future", "label": "1", "source": "a", "sourceRowId": "1"},
            {"task": "t", "text": "green future", "label": "0", "source": "b", "sourceRowId": "9"},
            {"task": "u", "text": "green future", "label": "0", "source": "b", "sourceRowId": "9"}]
    res = reports.dedupe_text(rows)
    assert res == {"duplicates": 1, "labelConflicts": 1}
    assert rows[1]["duplicateOf"] == "a:1" and rows[0]["labelConflict"] and rows[2]["duplicateOf"] is None


class _Resp(io.BytesIO):
    def __init__(self, data: bytes, length: int, status: int = 200):
        super().__init__(data)
        self.status, self.headers = status, {"Content-Length": str(length)}

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def _isolate(monkeypatch, tmp_path):
    monkeypatch.setattr(fetch, "RAW", tmp_path / "raw")
    monkeypatch.setattr(fetch, "SERVICE_ROOT", tmp_path)
    c = fetch.Client("x/1", min_interval=0)
    monkeypatch.setattr(c, "check", lambda url: (True, ""))
    return c


def test_truncated_download_is_refused(monkeypatch, tmp_path):
    c = _isolate(monkeypatch, tmp_path)
    monkeypatch.setattr(fetch.urllib.request, "urlopen", lambda req, timeout: _Resp(b"abc", 10, 206 if req.headers.get("Range") else 200))
    d = fetch.fetch_file(c, {"id": "s", "category": "brsr"}, "https://h/x.csv", "x.csv", "v1")
    assert d.status == "failed" and "incomplete" in d.note
    assert not list((tmp_path / "raw").rglob("x.csv"))


def test_download_never_overwrites(monkeypatch, tmp_path):
    c = _isolate(monkeypatch, tmp_path)
    src = {"id": "s", "category": "brsr"}
    body = {"data": b"one"}
    monkeypatch.setattr(fetch.urllib.request, "urlopen", lambda req, timeout: _Resp(body["data"], len(body["data"])))
    assert fetch.fetch_file(c, src, "https://h/x.csv", "x.csv", "v1").status == "downloaded"
    assert fetch.fetch_file(c, src, "https://h/x.csv", "x.csv", "v1").status == "unchanged"
    body["data"] = b"two!"
    d = fetch.fetch_file(c, src, "https://h/x.csv", "x.csv", "v1")
    assert d.status == "new_version" and d.version == "v1-2"
    assert (tmp_path / "raw" / "brsr" / "s" / "v1" / "x.csv").read_bytes() == b"one"


def test_truncated_gzip_fails_integrity(tmp_path):
    p = tmp_path / "a.csv.gz"
    p.write_bytes(gzip.compress(b"x" * 10000)[:-12])
    with pytest.raises(EOFError):
        fetch.check_integrity(p)


def test_crosscheck_converts_the_filed_unit_before_comparing():
    from src.datasets.processors import crosscheck
    assert crosscheck._agreement("energyTotal", 3980.14, "Terajoule", 3980140.0)[0] == "agree_after_unit_conversion"
    assert crosscheck._agreement("scope1Emissions", 700.19, "MtCO2e", 700.19)[0] == "agree"  # BRSR metric tonnes
    assert crosscheck._agreement("scope1Emissions", 10, "tCO2e", 25)[0] == "conflict"
    assert crosscheck._agreement("scope1Emissions", 10, "tCO2e", None)[0] == "unverifiable"
