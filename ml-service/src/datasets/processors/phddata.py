"""Phddata (CC BY 4.0) → long ESG facts + revenue by basis, each row validated against the official XBRL.

ESG: the Principle 6 tables (energy, emissions, water) that were extracted from annual-report PDFs.
For each company-year we take the current-year value of a small set of rows whose label is
unambiguous, read the unit from the value cell → row label → table header, and convert only a
known unit. Every row keeps the PDF page/table/row it came from.

Validation against the official XBRL value for the same company and year (current-year filing or
the prior-year column of the next filing):
  confirmed (within 1%) · close (within 5%) · scale_mismatch (off by a unit factor such as 1000 or
  3.6) · conflict · unverifiable (no official value to compare).
Nothing here is written into the scored esgmetrics.
"""
from __future__ import annotations

import csv
import gzip
import re
from collections import defaultdict
from pathlib import Path

from src.datasets import units
from src.datasets.companies import CompanyMap

SOURCE = "phddata"
FY_LABEL = {"2018-2019": "FY19", "2019-2020": "FY20", "2020-2021": "FY21", "2021-2022": "FY22",
            "2022-2023": "FY23", "2023-2024": "FY24", "2024-2025": "FY25", "2025-2026": "FY26"}

ROW_RULES = {
    "energyTotal": lambda l: re.search(r"total energy consum", l) and not re.search(r"renewable|per |intensity|from ", l),
    "scope1Emissions": lambda l: re.search(r"total scope ?1", l) and not re.search(r"intensity|per |scope ?2", l),
    "scope2Emissions": lambda l: re.search(r"total scope ?2", l) and not re.search(r"intensity|per |scope ?1", l),
    "waterWithdrawal": lambda l: re.search(r"total volume of water withdrawal", l) and not re.search(r"intensity|per ", l),
}
_VALUE = re.compile(r"\(?(-?[\d,]+(?:\.\d+)?)\)?\s*[*#^@$]*\s*([A-Za-z][A-Za-z0-9/ .₂]{0,24})?")
SCALE_FACTORS = (1000, 0.001, 3.6, 1 / 3.6, 3600, 1 / 3600, 1e6, 1e-6, 0.0036, 1 / 0.0036, 100, 0.01, 10, 0.1, 1e5, 1e-5)

ESG_FIELDS = ["source", "symbol", "matchedBy", "sourceSymbol", "cin", "fiscalYear", "field", "value", "unit",
              "valueAsPrinted", "unitAsPrinted", "unitStatus", "boundary", "pdfPage", "tableNo", "rowNo", "rowLabel",
              "extractionMethod", "sourceQc", "officialValue", "officialBasis", "officialBoundary", "validation", "ratioToOfficial",
              "duplicateCandidates", "duplicatesDisagree"]


def parse_value(cell: str | None) -> float | None:
    if not cell:
        return None
    t = cell.replace("−", "-").strip()
    m = _VALUE.fullmatch(t)
    if not m or not re.search(r"\d", m.group(1)):
        return None
    try:
        return float(m.group(1).replace(",", ""))
    except ValueError:
        return None


def _open(path: Path):
    return gzip.open(path, "rt", encoding="utf-8-sig") if path.suffix == ".gz" else open(path, encoding="utf-8-sig")


def identity_by_symbol_year(section_a: Path) -> dict[tuple[str, str], dict]:
    """{(source symbol, fy): {"cin", "boundary"}} from Section A. Boundary is "standalone" or
    "consolidated" only when the report says so in words; otherwise it stays unknown (None)."""
    out: dict[tuple[str, str], dict] = {}
    cin_rx = re.compile(r"[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}")
    with _open(section_a) as fh:
        for row in csv.DictReader(fh):
            cells = [row.get(f"c{i}") or "" for i in range(1, 16)]
            low = [c.lower() for c in cells]
            ident = out.setdefault((row["symbol"], row["fy"]), {"cin": None, "boundary": None})
            if ident["cin"] is None and any("corporate identity number" in c for c in low):
                ident["cin"] = next((c.strip().upper() for c in cells if cin_rx.fullmatch(c.strip().upper())), None)
            j = next((i for i, c in enumerate(low) if "reporting boundary" in c), None)
            if j is not None and ident["boundary"] is None:
                rest = " ".join(low[j + 1:])
                has_c, has_s = "consolidated" in rest, "standalone" in rest
                ident["boundary"] = "consolidated" if has_c and not has_s else "standalone" if has_s and not has_c else None
    return out


def validate(value: float | None, official: float | None) -> tuple[str, float | None]:
    if value is None or official is None:
        return "unverifiable", None
    if official == 0:
        return ("confirmed", None) if value == 0 else ("conflict", None)
    ratio = value / official
    if abs(ratio - 1) <= 0.01:
        return "confirmed", ratio
    if abs(ratio - 1) <= 0.05:
        return "close", ratio
    if any(abs(ratio / f - 1) <= 0.02 for f in SCALE_FACTORS):
        return "scale_mismatch", ratio
    return "conflict", ratio


def esg_facts(p6: Path, section_a: Path | None, cmap: CompanyMap, ref: dict) -> tuple[list[dict], dict]:
    """Returns (rows, stats). One row per (company, year, field): the first matching table row."""
    idents = identity_by_symbol_year(section_a) if section_a and section_a.exists() else {}
    headers: dict[tuple, str] = {}
    sections: dict[tuple, str] = {}
    picked: dict[tuple, dict] = {}
    stats = defaultdict(int)
    with _open(p6) as fh:
        for row in csv.DictReader(fh):
            stats["sourceRows"] += 1
            key_t = (row["symbol"], row["fy"], row["pdf_page"], row["table_no"])
            cells = [row.get(f"c{i}") or "" for i in range(2, 16)]
            if row["row_no"] == "1":
                headers[key_t] = " ".join([row.get("c1") or ""] + cells)
            label = (row.get("c1") or "").lower()
            if not any(parse_value(c) is not None for c in cells) and units.find_units(label):
                sections[key_t] = row.get("c1") or ""  # a sub-header such as "From renewable sources (in GJ)"
            fy = FY_LABEL.get(row["fy"])
            if not fy:
                continue
            for field, rule in ROW_RULES.items():
                if not rule(label):
                    continue
                idx = next((i for i, c in enumerate(cells) if parse_value(c) is not None), None)
                if idx is None:
                    stats["labelWithoutNumber"] += 1
                    continue
                first = picked.get((row["symbol"], fy, field))
                if first is not None:
                    # the same row label again (repeated table, page break, standalone + consolidated):
                    # the first one is kept, the duplicate is counted and compared
                    first["duplicateCandidates"] += 1
                    if parse_value(cells[idx]) != parse_value(first["valueAsPrinted"]):
                        first["duplicatesDisagree"] = True
                    continue
                ident = idents.get((row["symbol"], row["fy"]), {})
                sym, how = cmap.match(symbol=row["symbol"], cin=ident.get("cin"))
                value = parse_value(cells[idx])
                unit_column = " ".join(c for i, c in enumerate(cells) if i != idx and parse_value(c) is None)
                printed_unit, ukey, ustatus = units.resolve(field, cells[idx], unit_column, row.get("c1") or "",
                                                            sections.get(key_t, ""), headers.get(key_t, ""))
                canonical = units.to_canonical(field, value, ukey) if ukey else None
                off = ref.get((sym, fy), {}) if sym else {}
                verdict, ratio = validate(canonical, off.get(field))
                if canonical is None and off.get(field) is not None and value is not None:
                    # unit unknown: still say whether the printed number agrees with the official one
                    v2, ratio = validate(value, off.get(field))
                    verdict = {"confirmed": "confirmed_number_unit_unknown", "close": "close_number_unit_unknown"}.get(v2, "unverifiable")
                picked[(row["symbol"], fy, field)] = {
                    "source": SOURCE, "symbol": sym, "matchedBy": how, "sourceSymbol": row["symbol"],
                    "cin": ident.get("cin"), "fiscalYear": fy, "field": field,
                    "value": canonical, "unit": _canon_unit(field) if canonical is not None else None,
                    "valueAsPrinted": cells[idx].strip(), "unitAsPrinted": printed_unit, "unitStatus": ustatus,
                    "boundary": ident.get("boundary"), "pdfPage": row["pdf_page"], "tableNo": row["table_no"], "rowNo": row["row_no"],
                    "rowLabel": (row.get("c1") or "").strip()[:200], "extractionMethod": row.get("method"),
                    "sourceQc": row.get("qc") or None, "officialValue": off.get(field), "officialBasis": off.get("basis"),
                    "officialBoundary": off.get("boundary"),
                    "validation": verdict, "ratioToOfficial": round(ratio, 6) if ratio is not None else None,
                    "duplicateCandidates": 0, "duplicatesDisagree": False}
    rows = list(picked.values())
    stats["factsExtracted"] = len(rows)
    stats["matchedToUniverse"] = sum(1 for r in rows if r["symbol"])
    return rows, dict(stats)


def _canon_unit(field: str) -> str:
    return {"energy": "GJ", "ghg": "tCO2e", "water": "kL", "mass": "tonnes", "money": "₹ crore"}[units.FIELD_DIMENSION[field]]


FIN_FIELDS = ["source", "symbol", "matchedBy", "sourceSymbol", "fiscalYear", "basis", "periodType", "sectorFormat",
              "revenueFromOperationsCr", "profitForYearCr", "totalAssetsCr", "declaredUnitPl", "factorPl", "sourceQcFlags", "usable"]


def _num(v: str | None) -> float | None:
    try:
        return float(v) if v not in (None, "") else None
    except ValueError:
        return None


def financial_rows(fin_files: list[Path], cmap: CompanyMap) -> tuple[list[dict], dict]:
    """Revenue / profit / assets by basis (standalone or consolidated). Values in the dataset are
    already scaled to ₹ crore by its own declared-unit factor; a row with a scale-outlier QC flag or an
    unknown declared unit is kept but marked usable = False."""
    out, stats = [], defaultdict(int)
    for path in fin_files:
        if not path.exists():
            continue
        with _open(path) as fh:
            for row in csv.DictReader(fh):
                stats["sourceRows"] += 1
                sym, how = cmap.match(symbol=row["symbol"])
                if not sym:
                    continue
                fy = f"FY{row['fy_end_year'][2:]}" if row.get("fy_end_year") else FY_LABEL.get(row.get("fy", ""))
                flags = row.get("qc_flags") or ""
                unit = (row.get("declared_unit_pl") or "").lower()
                usable = unit not in ("", "unknown") and "scale_outlier" not in flags and "prior_column_only" not in flags
                out.append({"source": SOURCE, "symbol": sym, "matchedBy": how, "sourceSymbol": row["symbol"],
                            "fiscalYear": fy, "basis": row.get("basis"), "periodType": row.get("period_type"),
                            "sectorFormat": row.get("sector_format"),
                            "revenueFromOperationsCr": _num(row.get("revenue_from_operations")),
                            "profitForYearCr": _num(row.get("profit_for_year")), "totalAssetsCr": _num(row.get("total_assets")),
                            "declaredUnitPl": unit or None, "factorPl": _num(row.get("factor_pl")),
                            "sourceQcFlags": flags or None, "usable": usable})
    stats["rowsInUniverse"] = len(out)
    stats["usable"] = sum(1 for r in out if r["usable"])
    return out, dict(stats)
