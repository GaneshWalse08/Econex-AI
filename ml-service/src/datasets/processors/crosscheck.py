"""FY2025-26 cross-checks from two independent parsers of the same official XBRL filings.

* Climate India (CC-style open reuse with attribution): values "as filed" for Nifty-50 companies
  (brsr_nifty50.csv) and Scope 1/2 for every filer (census_all_filers.csv). Agreement with our own
  XBRL parser is a test of OUR parser; disagreement is reported, never auto-corrected.
* TIGZIG VIGIL (no redistribution): its data-quality flags (unit errors, consolidated filings,
  implausible values) for our companies, kept for internal review only.
"""
from __future__ import annotations

import csv
import gzip
from datetime import date
from pathlib import Path

from src.datasets import units
from src.datasets.companies import CompanyMap
from src.datasets.processors.phddata import validate
from src.fundamentals.statements import fiscal_year_label

CI_FIELDS = {"scope1_tco2e": "scope1Emissions", "scope2_tco2e": "scope2Emissions", "energy_total_gj": "energyTotal",
             "water_withdrawal_kl": "waterWithdrawal", "waste_generated_mt": "wasteGenerated"}
CENSUS_FIELDS = {"s1": "scope1Emissions", "s2": "scope2Emissions"}
CHECK_FIELDS = ["source", "symbol", "matchedBy", "fiscalYear", "field", "externalValue", "externalValueCanonical", "externalUnitAsFiled",
                "externalBoundary", "officialValue", "officialBoundary", "agreement", "ratio"]


def _open(path: Path):
    return gzip.open(path, "rt", encoding="utf-8-sig") if path.suffix == ".gz" else open(path, encoding="utf-8-sig")


def _num(v) -> float | None:
    try:
        return float(str(v).replace(",", "")) if v not in (None, "") else None
    except ValueError:
        return None


def _agreement(field: str, ext: float | None, unit: str | None, off: float | None) -> tuple[str, float | None, float | None]:
    """Converts the as-filed value with its own unit tag first (Terajoule, ktCO2e …). An ambiguous
    tag such as MtCO2e is compared unconverted, because the official BRSR taxonomy uses it for
    metric tonnes (the same reading our XBRL parser applies)."""
    _, key, status = units.resolve(field, unit or "")
    canonical = units.to_canonical(field, ext, key) if (ext is not None and key) else ext
    verdict, ratio = validate(canonical, off)
    label = {"confirmed": "agree", "close": "agree_within_5pct"}.get(verdict, verdict)
    if label.startswith("agree") and key and canonical != ext:
        label += "_after_unit_conversion"
    return label, ratio, canonical


def climate_india(files: dict[str, Path], cmap: CompanyMap, ref: dict) -> tuple[list[dict], dict]:
    rows, stats = [], {"companiesInFile": 0, "matched": 0}
    curated = files.get("brsr_nifty50.csv")
    if curated and curated.exists():
        with _open(curated) as fh:
            for r in csv.DictReader(fh):
                stats["companiesInFile"] += 1
                sym, how = cmap.match(symbol=r.get("symbol"), name=r.get("company"))
                if not sym:
                    continue
                stats["matched"] += 1
                fy = f"FY{str(r.get('fy_to') or '2026')[-2:]}"
                off = ref.get((sym, fy), {})
                for col, field in CI_FIELDS.items():
                    ext = _num(r.get(col))
                    if ext is None:
                        continue  # not filed: stays missing
                    a, ratio, canon = _agreement(field, ext, r.get(f"{col}_unit"), off.get(field))
                    rows.append({"source": "climate_india", "symbol": sym, "matchedBy": how, "fiscalYear": fy, "field": field,
                                 "externalValue": ext, "externalValueCanonical": canon, "externalUnitAsFiled": r.get(f"{col}_unit") or None,
                                 "externalBoundary": r.get("reporting_boundary") or None, "officialValue": off.get(field),
                                 "officialBoundary": off.get("boundary"), "agreement": a,
                                 "ratio": round(ratio, 6) if ratio is not None else None})
    census = files.get("census_all_filers.csv")
    if census and census.exists():
        seen = {(r["symbol"], r["field"]) for r in rows}
        with _open(census) as fh:
            for r in csv.DictReader(fh):
                sym, how = cmap.match(symbol=r.get("symbol"), name=r.get("company"))
                if not sym:
                    continue
                off = ref.get((sym, "FY26"), {})
                for pre, field in CENSUS_FIELDS.items():
                    ext = _num(r.get(f"{pre}_value"))
                    if ext is None or (sym, field) in seen:
                        continue
                    a, ratio, canon = _agreement(field, ext, r.get(f"{pre}_unit"), off.get(field))
                    rows.append({"source": "climate_india_census", "symbol": sym, "matchedBy": how, "fiscalYear": "FY26",
                                 "field": field, "externalValue": ext, "externalValueCanonical": canon, "externalUnitAsFiled": r.get(f"{pre}_unit") or None,
                                 "externalBoundary": None, "officialValue": off.get(field), "officialBoundary": off.get("boundary"),
                                 "agreement": a, "ratio": round(ratio, 6) if ratio is not None else None})
    stats["checks"] = len(rows)
    stats["agree"] = sum(1 for r in rows if r["agreement"].startswith("agree"))
    stats["symbolsChecked"] = len({r["symbol"] for r in rows})
    return rows, stats


FLAG_FIELDS = ["source", "symbol", "matchedBy", "fiscalYear", "periodEnd", "section", "field", "issueType", "severity",
               "action", "description", "detected"]


def tigzig_flags(files: dict[str, Path], cmap: CompanyMap) -> tuple[list[dict], dict]:
    path = files.get("vigil_brsr_dq_flags.csv")
    rows, total = [], 0
    if not path or not path.exists():
        return rows, {"sourceRows": 0}
    with _open(path) as fh:
        for r in csv.DictReader(fh):
            total += 1
            sym, how = cmap.match(symbol=r.get("symbol"))
            if not sym:
                continue
            fy = None
            try:
                fy = fiscal_year_label(date.fromisoformat(r.get("period_end") or ""))
            except ValueError:
                pass
            rows.append({"source": "tigzig_vigil", "symbol": sym, "matchedBy": how, "fiscalYear": fy,
                         "periodEnd": r.get("period_end"), "section": r.get("section"), "field": r.get("field"),
                         "issueType": r.get("issue_type"), "severity": r.get("severity"), "action": r.get("action"),
                         "description": (r.get("description") or "")[:500], "detected": r.get("detected")})
    return rows, {"sourceRows": total, "flagsForUniverse": len(rows), "symbolsFlagged": len({r["symbol"] for r in rows})}
