"""SEBI BRSR XBRL filing → one esgmetrics record (current year + prior-year values for checks).

The rules live in config/brsr_xbrl_mapping.json and were written from the real filings
(taxonomy in-capmkt 2026-02-28). Each field rule is one of:

  {"element": E, "dims": {axis: member}, "scale": k}    one fact; dims must match EXACTLY
  {"sum": [rule, …]} / {"max": [rule, …]}                combine several facts (all must exist)
  {"countRows": {"element": E, "axis": A}}               number of table rows with a value > 0;
                                                          no rows = 0 (the table is mandatory)

"Current year" = contexts whose period equals the filing's own DateOfStart/EndOfFinancialYear;
"prior year" = DateOfStart/EndOfPreviousYear. Units come from the fact's own unitRef, converted
with metrics.to_canonical after applying the mapping's unit notes (e.g. MtCO2e = metric tonnes).
Nothing is guessed: a field whose rule finds no fact is missing (None).

XML note: standard-library parser; external entities are not resolved.
"""
from __future__ import annotations

import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path

from src.esg.metrics import to_canonical

IDENTITY = ("NSESymbol", "NameOfTheCompany", "ScripCode", "CorporateIdentityNumber", "ReportingBoundary",
            "DateOfStartOfFinancialYear", "DateOfEndOfFinancialYear", "DateOfStartOfPreviousYear", "DateOfEndOfPreviousYear")


def _local(tag: str) -> str:
    return tag.split("}", 1)[1] if tag.startswith("{") else tag


def parse_filing(path: Path) -> dict:
    """Facts with their context period/dimensions and unit. Read-only, nothing interpreted."""
    root = ET.parse(path).getroot()
    contexts, units, facts = {}, {}, []
    for el in root.iter():
        name = _local(el.tag)
        if name == "context":
            start = end = None
            dims = {}
            for x in el.iter():
                xn = _local(x.tag)
                if xn == "startDate":
                    start = (x.text or "").strip()
                elif xn in ("endDate", "instant"):
                    end = (x.text or "").strip()
                elif xn in ("explicitMember", "typedMember"):
                    dims[(x.get("dimension") or "").split(":")[-1]] = ((x.text or "").strip().split(":")[-1]
                                                                       if xn == "explicitMember" else "".join(x.itertext()).strip())
            contexts[el.get("id")] = {"start": start, "end": end, "dims": dims}
        elif name == "unit":
            units[el.get("id")] = "/".join((m.text or "").split(":")[-1] for m in el.iter() if _local(m.tag) == "measure")
    for el in root.iter():
        ctx = el.get("contextRef")
        if ctx is None or ctx not in contexts:
            continue
        facts.append({"element": _local(el.tag), "context": ctx, **contexts[ctx], "unit": units.get(el.get("unitRef")),
                      "value": (el.text or "").strip()})
    identity = {}
    for f in facts:
        if f["element"] in IDENTITY and not f["dims"] and f["element"] not in identity:
            identity[f["element"]] = f["value"]
    return {"facts": facts, "identity": identity}


def _num(text: str) -> float | None:
    try:
        return float(text.replace(",", ""))
    except (AttributeError, ValueError):
        return None


class _Year:
    def __init__(self, filing: dict, start: str | None, end: str | None):
        self.facts = [f for f in filing["facts"] if f["end"] == end and (f["start"] in (None, start))]

    def find(self, element: str, dims: dict) -> list[dict]:
        return [f for f in self.facts if f["element"] == element and f["dims"] == dims]


def _apply(rule: dict, year: _Year, field: str, method: dict, unit_notes: dict) -> tuple[float | None, dict | None, str | None]:
    """Returns (canonical value, source, problem)."""
    if "sum" in rule or "max" in rule:
        parts = [_apply(r, year, field, method, unit_notes) for r in rule.get("sum") or rule["max"]]
        if any(v is None for v, _, _ in parts):
            missing = next(p for v, _, p in parts if v is None)
            return None, None, missing
        values = [v for v, _, _ in parts]
        value = sum(values) if "sum" in rule else max(values)
        return value, {"combine": "sum" if "sum" in rule else "max", "parts": [s for _, s, _ in parts]}, None
    if "countRows" in rule:
        spec = rule["countRows"]
        rows = [f for f in year.facts if f["element"] == spec["element"] and spec["axis"] in f["dims"]]
        n = sum(1 for f in rows if (_num(f["value"]) or 0) > 0)
        return float(n), {"element": spec["element"], "rows": len(rows), "rowsWithAmount": n}, None
    hits = year.find(rule["element"], rule.get("dims", {}))
    if not hits:
        return None, None, f"no fact {rule['element']}"
    values = {h["value"] for h in hits}
    if len(values) > 1:
        return None, None, f"{rule['element']} has {len(values)} different values"
    h = hits[0]
    raw = _num(h["value"])
    if raw is None:
        return None, None, f"{rule['element']} is not a number ({h['value'][:20]!r})"
    unit = h["unit"]
    note = unit_notes.get(unit or "")
    if note and note.get("reject"):
        return None, None, f"unit '{unit}' rejected ({note['why']})"
    target_unit = note["as"] if note else unit
    if unit == "pure" or unit is None:
        value = raw * rule.get("scale", 1)
    else:
        try:
            value = to_canonical(field, raw, target_unit, method)
        except ValueError as exc:
            return None, None, str(exc)
    return value, {"element": rule["element"], "context": h["context"], "unit": unit, "originalValue": raw}, None


# Section A of BRSR ("general disclosures"): the company's own description of itself, assured with
# the rest of the core. Read as filed; nothing is summarised or interpreted here.
ACTIVITY_AXIS = "DetailsOfBusinessActivitiesAccountingForNinetyPercentOfTheTurnoverAxis"
PRODUCT_AXIS = "ProductsOrServicesSoldByTheEntityAccountingForNinetyPercentOfTheTurnoverAxis"
GROUP_AXIS = "HoldingSubsidiaryAssociateCompaniesAndJointVenturesAxis"
CSR_AXIS = "CSRProjectsAxis"


def _rows(facts: list[dict], axis: str) -> list[dict[str, str]]:
    """Table rows of an axis, in filing order: [{element: value}] (row order = the member's number)."""
    rows: dict[str, dict[str, str]] = {}
    for f in facts:
        if axis in f["dims"] and len(f["dims"]) == 1:
            rows.setdefault(f["dims"][axis], {})[f["element"]] = f["value"]
    def order(m: str) -> tuple[int, str]:
        digits = "".join(ch for ch in m if ch.isdigit()) or "0"
        return int(digits[-6:]), m
    return [rows[k] for k in sorted(rows, key=order)]


def _one(facts: list[dict], element: str, dims: dict | None = None) -> str | None:
    return next((f["value"] for f in facts if f["element"] == element and f["dims"] == (dims or {})), None)


def extract_profile(filing: dict, cy: "_Year") -> dict:
    facts = filing["facts"]
    num = _num
    activities = [{"activity": r.get("DescriptionOfMainActivity"), "description": r.get("DescriptionOfBusinessActivity"),
                   "shareOfTurnover": num(r.get("PercentageOfTotalTurnoverForBusinessActivities"))}
                  for r in _rows(facts, ACTIVITY_AXIS) if r.get("DescriptionOfMainActivity") or r.get("DescriptionOfBusinessActivity")]
    products = [{"product": r.get("ProductOrServiceSoldByTheEntity"), "nicCode": r.get("NICCodeOfProductOrServiceSoldByTheEntity"),
                 "shareOfTurnover": num(r.get("PercentageOfTotalTurnoverForProductOrServiceSold"))}
                for r in _rows(facts, PRODUCT_AXIS) if r.get("ProductOrServiceSoldByTheEntity")]
    group = [{"name": r.get("NameOfTheHoldingOrSubsidiaryAssociateCompaniesOrJointVentures"),
              "category": r.get("CategoryOfCompany"), "shareHeld": num(r.get("PercentageOfSharesHeldByListedEntity"))}
             for r in _rows(facts, GROUP_AXIS) if r.get("NameOfTheHoldingOrSubsidiaryAssociateCompaniesOrJointVentures")]
    locations = {}
    for f in cy.facts:
        if f["element"] == "NumberOfLocations" and set(f["dims"]) == {"LocationAxis", "GeographicalAxis"}:
            kind = {"PlantMember": "plants", "OfficeMember": "offices"}.get(f["dims"]["LocationAxis"])
            where = {"NationalMember": "India", "InternationalMember": "Abroad"}.get(f["dims"]["GeographicalAxis"])
            if kind and where:
                locations[f"{kind}{where}"] = num(f["value"])
    csr = _rows(facts, CSR_AXIS)
    beneficiaries = [num(r.get("NumberOfPersonsBenefittedFromCSRProjects")) for r in csr]
    exchanges = sorted({f["value"] for f in facts if f["element"] == "NameOfStockExchangeWhereTheCompanyIsListed"})
    net_worth, paid_up = num(_one(facts, "NetWorth")), num(_one(facts, "ValueOfSharesPaidUp"))
    return {
        "activities": activities,
        "products": products,
        "locations": locations,
        "markets": {"states": num(_one(cy.facts, "NumberOfStatesWhereMarketServedByTheEntity")),
                    "countries": num(_one(cy.facts, "NumberOfCountriesWhereMarketServedByTheEntity")),
                    "exportShare": num(_one(cy.facts, "PercentageOfContributionOfExportsInTheTotalTurnoverOfTheEntity"))},
        "group": group,
        "netWorthCr": None if net_worth is None else net_worth / 1e7,
        "paidUpCapitalCr": None if paid_up is None else paid_up / 1e7,
        "website": _one(facts, "WebsiteOfCompany"),
        "registeredOffice": _one(facts, "AddressOfRegisteredOfficeOfCompany"),
        "exchanges": exchanges,
        "csr": {"projects": len(csr), "beneficiaries": sum(b for b in beneficiaries if b) if any(beneficiaries) else None},
        "assuranceProvider": next((f["value"] for f in facts
                                   if f["element"] == "NameOfTheCompanyOrLLPOrFirmOfAssessmentOrAssuranceProvider"), None),
    }


def extract(path: Path, mapping: dict, method: dict) -> dict:
    """{identity, periodEnd, raw, sources, previousRaw, assurance, problems}."""
    filing = parse_filing(path)
    ident = filing["identity"]
    cy = _Year(filing, ident.get("DateOfStartOfFinancialYear"), ident.get("DateOfEndOfFinancialYear"))
    py = _Year(filing, ident.get("DateOfStartOfPreviousYear"), ident.get("DateOfEndOfPreviousYear"))
    notes = mapping.get("unitNotes", {})
    raw, sources, previous, problems = {}, {}, {}, []
    for field, rule in mapping["fields"].items():
        if not rule or not rule.get("verified"):
            continue
        value, src, problem = _apply(rule, cy, field, method, notes)
        if value is not None:
            raw[field], sources[field] = value, {**src, "file": path.name}
        elif problem:
            problems.append(f"{field}: {problem}")
        if not rule.get("currentYearOnly"):
            pv, _, _ = _apply(rule, py, field, method, notes)
            if pv is not None:
                previous[field] = pv
    assurance = None
    a = mapping.get("assurance")
    if a:
        level = next((f["value"] for f in cy.facts if f["element"] == a["element"] and not f["dims"]), None)
        assurance = (level or "").strip().lower() or None
        if assurance not in ("reasonable", "limited"):
            assurance = "none"
    end = ident.get("DateOfEndOfFinancialYear")
    start = ident.get("DateOfStartOfFinancialYear")
    months = None
    if start and end:
        s, e = date.fromisoformat(start), date.fromisoformat(end)
        months = (e.year - s.year) * 12 + e.month - s.month + 1
    return {"identity": ident, "periodEnd": date.fromisoformat(end) if end else None, "periodMonths": months,
            "raw": raw, "sources": sources, "previousRaw": previous, "assurance": assurance, "problems": problems,
            "profile": extract_profile(filing, cy)}
