"""BRSR data loaders: files a person downloaded themselves → validated esgmetrics records.

Two routes, both keep a source reference for every number:

1. CSV transcription (long format, one row per reported field):
       symbol,fiscalYear,periodEnd,field,value,unit,assurance,sourceFile,sourcePage,notes
   Empty `value` = not disclosed (skipped, never zero). Units are converted to the canonical unit
   of the field (e.g. MWh → GJ); an unknown or incompatible unit is rejected, not guessed.

2. XBRL (the machine-readable BRSR filing). `inspect_xbrl` lists every fact in a filing so a
   person can see the real element names; `config/brsr_xbrl_mapping.json` maps our fields to those
   names. We deliberately do NOT ship guessed element names: a field with no verified mapping is
   simply not read.

XML note: parsed with the standard library (expat); external entities are not resolved.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import date
from pathlib import Path

from src.esg.metrics import to_canonical

CSV_COLUMNS = ["symbol", "fiscalYear", "periodEnd", "field", "value", "unit", "assurance", "sourceFile", "sourcePage", "notes"]
ASSURANCE = {"reasonable", "limited", "none"}
MAPPING_PATH = Path(__file__).resolve().parents[2] / "config" / "brsr_xbrl_mapping.json"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def csv_template(method: dict, symbol: str = "SYMBOL", fiscal_year: str = "FY25", period_end: str = "2025-03-31") -> str:
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(CSV_COLUMNS)
    for field, spec in method["rawFields"].items():
        w.writerow([symbol, fiscal_year, period_end, field, "", spec["unit"], "none", "", "", spec["label"]])
    return buf.getvalue()


def _parse_number(text: str) -> float:
    return float(text.replace(",", "").strip())


def parse_csv(text: str, method: dict, known_symbols: set[str]) -> tuple[dict, list[str]]:
    """Returns ({(symbol, fiscalYear): record}, errors). A row with an error is skipped and reported."""
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    missing_cols = [c for c in ("symbol", "fiscalYear", "periodEnd", "field", "value", "unit") if c not in (reader.fieldnames or [])]
    if missing_cols:
        return {}, [f"missing columns: {', '.join(missing_cols)}"]
    records: dict[tuple[str, str], dict] = {}
    errors: list[str] = []
    for n, row in enumerate(reader, start=2):  # line 1 is the header
        row = {k: (v or "").strip() for k, v in row.items() if k}
        if not row.get("value"):
            continue  # not disclosed
        where = f"line {n}"
        sym, fy, field = row["symbol"].upper(), row["fiscalYear"].upper(), row["field"]
        if sym not in known_symbols:
            errors.append(f"{where}: symbol '{sym}' is not in the universe")
            continue
        try:
            pe = date.fromisoformat(row["periodEnd"])
        except ValueError:
            errors.append(f"{where}: periodEnd '{row['periodEnd']}' is not a date like 2025-03-31")
            continue
        try:
            original = _parse_number(row["value"])
        except ValueError:
            errors.append(f"{where}: value '{row['value']}' is not a number")
            continue
        try:
            value = to_canonical(field, original, row.get("unit"), method)
        except ValueError as exc:
            errors.append(f"{where}: {exc}")
            continue
        rec = records.setdefault((sym, fy), {"symbol": sym, "fiscalYear": fy, "periodEnd": pe, "raw": {}, "sources": {},
                                             "assurance": None})
        if rec["periodEnd"] != pe:
            errors.append(f"{where}: {sym} {fy} has two different period ends ({rec['periodEnd']} and {pe})")
            continue
        if field in rec["raw"]:
            errors.append(f"{where}: {sym} {fy} {field} appears twice")
            continue
        level = (row.get("assurance") or "").lower()
        if level:
            if level not in ASSURANCE:
                errors.append(f"{where}: assurance must be one of {sorted(ASSURANCE)}")
                continue
            if rec["assurance"] and rec["assurance"] != level:
                errors.append(f"{where}: {sym} {fy} has conflicting assurance values")
                continue
            rec["assurance"] = level
        rec["raw"][field] = value
        rec["sources"][field] = {"originalValue": original, "originalUnit": row.get("unit") or None,
                                 "file": row.get("sourceFile") or None, "page": row.get("sourcePage") or None,
                                 "notes": row.get("notes") or None}
    return records, errors


# ---------------------------------------------------------------- XBRL

def _local(tag: str) -> tuple[str, str]:
    if tag.startswith("{"):
        ns, local = tag[1:].split("}", 1)
        return ns, local
    return "", tag


def inspect_xbrl(path: Path) -> dict:
    """All facts in an XBRL instance: {contexts, units, facts[{element, namespace, context, periodEnd,
    dimensional, unit, decimals, value}]}. Read-only; nothing is interpreted."""
    tree = ET.parse(path)
    root = tree.getroot()
    contexts, units, facts = {}, {}, []
    for el in root.iter():
        ns, local = _local(el.tag)
        if local == "context":
            end = None
            for p in el.iter():
                pl = _local(p.tag)[1]
                if pl in ("endDate", "instant") and p.text:
                    end = p.text.strip()
            dimensional = any(_local(x.tag)[1] in ("segment", "scenario") for x in el.iter())
            contexts[el.get("id")] = {"periodEnd": end, "dimensional": dimensional}
        elif local == "unit":
            measures = [m.text.strip() for m in el.iter() if _local(m.tag)[1] == "measure" and m.text]
            units[el.get("id")] = "/".join(measures)
    for el in root.iter():
        ctx = el.get("contextRef")
        if ctx is None:
            continue
        ns, local = _local(el.tag)
        c = contexts.get(ctx, {})
        facts.append({"element": local, "namespace": ns, "context": ctx, "periodEnd": c.get("periodEnd"),
                      "dimensional": c.get("dimensional"), "unit": units.get(el.get("unitRef")),
                      "decimals": el.get("decimals"), "value": (el.text or "").strip()})
    return {"contexts": contexts, "units": units, "facts": facts}


def load_mapping(path: Path | None = None) -> dict:
    return json.loads(Path(path or MAPPING_PATH).read_text(encoding="utf-8"))


def xbrl_record(path: Path, symbol: str, fiscal_year: str, period_end: date, mapping: dict, method: dict,
                assurance: str | None = None) -> tuple[dict, list[str]]:
    """Reads ONLY fields that have a verified mapping. Uses non-dimensional facts whose period ends on
    `period_end` (the company-wide figure for that year, not a breakdown or the previous year)."""
    info = inspect_xbrl(path)
    want = period_end.isoformat()
    rec = {"symbol": symbol.upper(), "fiscalYear": fiscal_year.upper(), "periodEnd": period_end, "raw": {}, "sources": {},
           "assurance": assurance}
    notes: list[str] = []
    for field, m in mapping.get("fields", {}).items():
        if not m or not m.get("element") or not m.get("verified"):
            continue
        cands = [f for f in info["facts"] if f["element"] == m["element"] and f["periodEnd"] == want and not f["dimensional"]]
        if not cands:
            notes.append(f"{field}: no fact {m['element']} for period ending {want}")
            continue
        vals = {f["value"] for f in cands}
        if len(vals) > 1:
            notes.append(f"{field}: {len(vals)} different values for {m['element']}; skipped, check the filing")
            continue
        try:
            original = _parse_number(cands[0]["value"])
            rec["raw"][field] = to_canonical(field, original, m.get("unit"), method)
        except ValueError as exc:
            notes.append(f"{field}: {exc}")
            continue
        rec["sources"][field] = {"originalValue": original, "originalUnit": m.get("unit"), "file": path.name,
                                 "element": m["element"], "context": cands[0]["context"]}
    return rec, notes
