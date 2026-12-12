"""ESG job: BRSR files → esgmetrics → (reliability, score) → esgdataquality / esgscores.

CLI (run from ml-service/):
  python -m src.esg.pipeline template --symbol TCS --fy FY25 --period-end 2025-03-31 > tcs.csv
  python -m src.esg.pipeline ingest-csv data/raw/brsr/transcribed.csv
  python -m src.esg.pipeline inspect-xbrl data/raw/brsr/TCS_FY25.xml [--out facts.csv]
  python -m src.esg.pipeline ingest-xbrl data/raw/brsr            (a folder of BRSR XBRL files, or one file)
  python -m src.esg.pipeline score

Nothing here downloads anything: files are supplied by a person who downloaded them from the
exchange's BRSR filings pages in a browser.
"""
from __future__ import annotations

import argparse
import csv
import json
import logging
import sys
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path

from pymongo import UpdateOne
from pymongo.database import Database

from src.core import db as dbm
from src.core.config import get_settings
from src.esg import brsr_xbrl, ingest
from src.esg.metrics import derive_indicators, load_methodology
from src.esg.reliability import assess, unit_outliers
from src.esg.methods import compare_methods
from src.esg.scoring import score_year
from src.fundamentals.pipeline import SOURCE as FUNDAMENTALS_SOURCE
from src.fundamentals.statements import fiscal_year_label
from src.ingestion.market_pipeline import _record_source
from src.market.universe import Universe, load_universe

log = logging.getLogger("esg")


def _as_date(v) -> date | None:
    if v is None:
        return None
    return v.date() if isinstance(v, datetime) else v


def store_records(db: Database, records: dict, file_path: Path, method_name: str, source_type: str) -> dict:
    """Upserts esgmetrics (one doc per symbol + fiscal year) and registers the file in esgreports."""
    dbm.ensure_collections(db)
    now = datetime.now(timezone.utc)
    digest = ingest.sha256_file(file_path)
    ops = []
    for rec in records.values():
        pe = rec["periodEnd"]
        # Fields from this file replace the same fields from earlier files; other fields are kept.
        sets = {"periodEnd": datetime(pe.year, pe.month, pe.day, tzinfo=timezone.utc), "sourceType": source_type,
                "updatedAt": now}
        for field, v in rec["raw"].items():
            sets[f"raw.{field}"] = v
            sets[f"sources.{field}"] = {**rec["sources"][field], "sha256": digest}
        if rec.get("assurance"):
            sets["assurance"] = rec["assurance"]
        for key in ("previousRaw", "reportingBoundary", "periodMonths", "filingProblems", "companyName", "profile"):
            if key in rec:
                sets[key] = rec[key]
        ops.append(UpdateOne({"symbol": rec["symbol"], "fiscalYear": rec["fiscalYear"]},
                             {"$set": sets, "$addToSet": {"reportRefs": digest}, "$setOnInsert": {"createdAt": now}},
                             upsert=True))
    if ops:
        db[dbm.ESG_METRICS].bulk_write(ops)
    db[dbm.ESG_REPORTS].update_one({"sha256": digest}, {"$set": {
        "fileName": file_path.name, "extractionMethod": method_name, "sourceType": source_type,
        "companies": sorted({r["symbol"] for r in records.values()}), "fieldCount": sum(len(r["raw"]) for r in records.values()),
        "ingestedAt": now}}, upsert=True)
    _record_source(db, "brsr_files", True, db[dbm.ESG_METRICS].count_documents({}), provider="company BRSR filings (files supplied by user)",
                   licence="Public regulatory disclosures (SEBI BRSR)", freshness="ANNUAL")
    return {"companyYears": len(ops), "fields": sum(len(r["raw"]) for r in records.values()), "sha256": digest}


def _norm_name(name: str) -> str:
    n = "".join(ch for ch in name.lower() if ch.isalnum() or ch == " ")
    for suffix in (" limited", " ltd"):
        n = n.removesuffix(suffix)
    return " ".join(n.split())


def match_symbol(identity: dict, names: dict[str, str]) -> str | None:
    """names: {symbol: company name} for the universe. The filing's own NSE symbol; if it is missing,
    an exact (normalised) company-name match. No fuzzy guessing."""
    sym = (identity.get("NSESymbol") or "").strip().upper()
    if sym in names:
        return sym
    name = _norm_name(identity.get("NameOfTheCompany") or "")
    hits = [s for s, n in names.items() if n and _norm_name(n) == name]
    return hits[0] if len(hits) == 1 and name else None


def xbrl_records(paths: list[Path], names: dict[str, str], method: dict, mapping: dict) -> tuple[list[tuple[Path, dict]], list[str]]:
    """Extracts every file; returns ([(file, record)], skipped-file messages). Two files for the same
    company and year are both refused rather than one silently winning."""
    out, skipped, seen = [], [], {}
    for p in paths:
        try:
            x = brsr_xbrl.extract(p, mapping, method)
        except Exception as exc:  # a malformed file must not stop the batch
            skipped.append(f"{p.name}: could not be read ({exc})")
            continue
        sym = match_symbol(x["identity"], names)
        if not sym:
            skipped.append(f"{p.name}: company '{x['identity'].get('NameOfTheCompany')}' is not in the ECONEX universe")
            continue
        if not x["periodEnd"] or not x["raw"]:
            skipped.append(f"{p.name}: no reporting period or no mapped values")
            continue
        fy = fiscal_year_label(x["periodEnd"])
        if (sym, fy) in seen:
            skipped.append(f"{p.name}: second file for {sym} {fy} (first: {seen[(sym, fy)]}); neither is replaced, check which is correct")
            continue
        seen[(sym, fy)] = p.name
        out.append((p, {"symbol": sym, "fiscalYear": fy, "periodEnd": x["periodEnd"], "raw": x["raw"],
                        "sources": x["sources"], "assurance": x["assurance"], "previousRaw": x["previousRaw"],
                        "reportingBoundary": x["identity"].get("ReportingBoundary"), "periodMonths": x["periodMonths"],
                        "filingProblems": x["problems"], "companyName": x["identity"].get("NameOfTheCompany"),
                        "profile": x["profile"]}))
    return out, skipped


def _revenue_fallback(db: Database) -> dict[tuple[str, str], float]:
    """Consolidated revenue (₹ crore) from our statements, used only when the BRSR revenue is missing."""
    out = {}
    for d in db[dbm.FUNDAMENTALS].find({"source": FUNDAMENTALS_SOURCE, "currency": "INR"},
                                      {"symbol": 1, "fiscalYear": 1, "raw.revenue": 1}):
        rev = (d.get("raw") or {}).get("revenue")
        if rev:
            out[(d["symbol"], d["fiscalYear"])] = rev / 1e7
    return out


MIN_PLAUSIBLE_TURNOVER_CR = 10  # every BRSR filer is among India's 1,000 largest listed companies
STATEMENT_BASIS = ("Consolidated revenue from annual statements (Yahoo). BRSR figures are often standalone, "
                   "so intensities may look lower than they really are.")


def resolve_revenue(brsr_cr: float | None, original: float | None, statement_cr: float | None) -> tuple[float | None, str | None, str | None]:
    """Revenue (₹ crore) used for intensities → (value, basis, reliability issue or None).

    BRSR turnover is tagged in rupees. Some filings put the crore figure in that tag, which reads
    as a turnover below ₹10 crore. The crore reading is accepted ONLY when our own annual-statement
    revenue for the same year confirms it (within 0.5–2×); otherwise the statement revenue is used
    (flagged), or revenue stays missing. Nothing is rescaled on a hunch."""
    if brsr_cr is not None and brsr_cr >= MIN_PLAUSIBLE_TURNOVER_CR:
        return brsr_cr, "BRSR (as reported in the filing)", None
    if brsr_cr is not None:  # implausibly small: the rupee tag is wrong
        if original and statement_cr and 0.5 <= original / statement_cr <= 2:
            return original, ("BRSR turnover, filed in ₹ crore although tagged as rupees; the crore reading was "
                              "confirmed against the annual statements."), \
                "Turnover was filed in crore under a rupee tag; corrected after checking it against the annual statements."
        if statement_cr:
            return statement_cr, STATEMENT_BASIS, ("Turnover in the filing is not usable: its scale does not match the "
                                                   "annual statements, so statement revenue is used instead.")
        return None, None, ("Turnover in the filing is implausibly small (probably crore tagged as rupees) and there is no "
                            "rupee revenue in our annual statements to confirm it, so per-₹-crore items are not computed.")
    if statement_cr:
        return statement_cr, STATEMENT_BASIS, None
    return None, None, None


def reporting_cycle(period_end: date | None, fiscal_year: str) -> str:
    """BRSR reporting cycle = the Indian financial year (Apr–Mar) in which the company's reporting
    period ENDS. A calendar-year reporter (Jan–Dec 2025) files in the same cycle as an Apr 2025 – Mar
    2026 reporter, so both are ranked together, not in a two-company group of their own. The
    company's own fiscal-year label is kept unchanged."""
    if period_end is None:
        return fiscal_year
    return f"FY{str(period_end.year + 1 if period_end.month >= 4 else period_end.year)[2:]}"


PRIOR_BASIS = "prior_year_column"


def _prior_fy(fy: str) -> str | None:
    return f"FY{int(fy[2:]) - 1:02d}" if fy[2:].isdigit() else None


def prior_year_records(metrics: list[dict], have: set[tuple[str, str]], statement_rev: dict[tuple[str, str], float]) -> list[dict]:
    """Every BRSR filing also reports the PREVIOUS year for most environment and safety items. Those
    figures become a prior-year record, unless a real filing for that year is loaded (it wins).
    BRSR gives turnover only for the current year, so the prior-year turnover is
        current BRSR turnover × (prior ÷ current consolidated revenue from the annual statements),
    which keeps the filing's own basis (often standalone); without both statement years it stays
    missing and per-₹-crore items are not computed. Governance items are current-year only in BRSR."""
    out = []
    for m in metrics:
        prev = m.get("previousRaw") or {}
        fy = _prior_fy(m["fiscalYear"])
        if not prev or not fy or (m["symbol"], fy) in have:
            continue
        cur_rev = (m.get("raw") or {}).get("revenueCr")
        a, b = statement_rev.get((m["symbol"], fy)), statement_rev.get((m["symbol"], m["fiscalYear"]))
        pe = _as_date(m.get("periodEnd"))
        out.append({**m, "fiscalYear": fy, "raw": {**prev, "revenueCr": cur_rev * a / b if cur_rev and a and b else None},
                    "periodEnd": pe.replace(year=pe.year - 1) if pe else None, "previousRaw": None, "assurance": None,
                    "sourceType": PRIOR_BASIS, "periodMonths": 12, "filingProblems": [],
                    "derivedFrom": f"{m['fiscalYear']} BRSR filing, previous-year column"})
    return out


def run_score(db: Database, uni: Universe, today: date | None = None) -> dict:
    dbm.ensure_collections(db)
    method = load_methodology()
    today = today or datetime.now(timezone.utc).date()
    sectors = {s.symbol: s.sector for s in uni.stocks}
    metrics = [m for m in db[dbm.ESG_METRICS].find({}) if m["symbol"] in sectors]
    if not metrics:
        return {"companyYears": 0, "message": "No BRSR data loaded yet. Load files with ingest-csv or ingest-xbrl first."}
    revenue_fb = _revenue_fallback(db)
    metrics = metrics + prior_year_records(metrics, {(m["symbol"], m["fiscalYear"]) for m in metrics}, revenue_fb)

    by_year: dict[str, list[dict]] = defaultdict(list)
    for m in metrics:
        raw = dict(m.get("raw") or {})
        original = ((m.get("sources") or {}).get("revenueCr") or {}).get("originalValue")
        prior = m.get("sourceType") == PRIOR_BASIS
        if prior:
            basis = ("Prior-year turnover estimated as this year's BRSR turnover scaled by the change in consolidated "
                     "revenue (annual statements)") if raw.get("revenueCr") else None
            revenue_issue = None
        else:
            raw["revenueCr"], basis, revenue_issue = resolve_revenue(raw.get("revenueCr"), original,
                                                                     revenue_fb.get((m["symbol"], m["fiscalYear"])))
        extra = [{"type": "revenue", "severity": "warning", "message": revenue_issue}] if revenue_issue else []
        if prior:
            extra.append({"type": "source", "severity": "info", "message": (
                f"Figures for {m['fiscalYear']} come from the previous-year column of the {m['derivedFrom'].split()[0]} "
                "BRSR filing. Governance and headcount-based items (women in the workforce, deaths per 10,000 people) are "
                "reported only for the current year, so this year has no overall ESG score and its Social score rests on "
                "fewer items. The Environment score is comparable when the same items were reported in both years.")})
        extra += [{"type": "filing", "severity": "warning", "message": p} for p in m.get("filingProblems") or []]
        if m.get("periodMonths") and m["periodMonths"] != 12:
            extra.append({"type": "period", "severity": "warning",
                          "message": f"The report covers {m['periodMonths']} months, not 12. Totals are not comparable with "
                                     "other companies; intensities (per ₹ crore of turnover) still are."})
        by_year[reporting_cycle(_as_date(m.get("periodEnd")), m["fiscalYear"])].append({
            "symbol": m["symbol"], "sector": sectors[m["symbol"]], "fiscalYear": m["fiscalYear"],
            "periodEnd": _as_date(m.get("periodEnd")), "raw": raw, "indicators": derive_indicators(raw),
            "assurance": m.get("assurance"), "sourceType": m.get("sourceType"), "revenueBasis": basis,
            "previousRaw": m.get("previousRaw"), "extraIssues": extra, "reportingBoundary": m.get("reportingBoundary"),
            "basis": PRIOR_BASIS if prior else "filing"})

    def fy_key(fy: str) -> int:
        return int(fy[2:]) if fy[2:].isdigit() else -1

    years_sorted = sorted(by_year, key=fy_key)
    previous: dict[str, dict] = {}
    now = datetime.now(timezone.utc)
    score_ops, quality_ops, method_ops = [], [], []
    latest_fy: dict[str, str] = {}
    for cycle in years_sorted:
        companies = by_year[cycle]
        outliers = unit_outliers(companies, method["reliability"]["unitOutlierZ"])
        unit_checked = sum(1 for c in companies if any(c["indicators"].get(k) for k in ("ghgIntensity", "energyIntensity"))) >= 5
        # Year-on-year check: the filing's own prior-year column if present, else the stored previous year.
        quality = {c["symbol"]: assess(c, method, today, c.get("previousRaw") or previous.get(c["symbol"]),
                                       outliers.get(c["symbol"]), unit_checked)
                   for c in companies}
        for c in companies:
            c["excluded"] = sorted(set(outliers.get(c["symbol"], [])) | set(quality[c["symbol"]]["excludedIndicators"]))
        fresh = {s: (q["freshnessFactor"] if q["freshnessFactor"] is not None else 1.0) for s, q in quality.items()}
        scores = score_year(companies, method, fresh)
        for c in companies:  # prior-year column: no governance data, so never an overall score or rank
            if c["basis"] == PRIOR_BASIS:
                sc = scores[c["symbol"]]
                sc.update({"rated": False, "esgScore": None, "rank": None, "rankOf": None, "notRatedReason": (
                    "Built from the previous-year column of the next year's BRSR filing. Governance and headcount-based "
                    "items are reported only for the current year, so there is no overall score; the Environment score "
                    "is the comparable part.")})
        method_scores, comparison = ({}, None)
        if any(sc["rated"] for sc in scores.values()):
            method_scores, comparison = compare_methods(companies, method, fresh, scores)
            method_ops.append(UpdateOne({"reportingCycle": cycle, "methodologyVersion": method["version"]},
                                        {"$set": {**comparison, "computedAt": now}}, upsert=True))
        for c in companies:
            sym = c["symbol"]
            fy = c["fiscalYear"]
            key = {"symbol": sym, "fiscalYear": fy}
            pe = c["periodEnd"]
            pe_dt = datetime(pe.year, pe.month, pe.day, tzinfo=timezone.utc) if pe else None
            score_ops.append(UpdateOne({**key, "methodologyVersion": method["version"]}, {"$set": {
                **scores[sym], "sector": c["sector"], "periodEnd": pe_dt, "indicators": c["indicators"],
                "revenueBasis": c["revenueBasis"], "assurance": c["assurance"] or "none",
                "reportingBoundary": c.get("reportingBoundary"), "reportingCycle": cycle, "basis": c["basis"],
                "methodScores": method_scores.get(sym),
                "reliabilityScore": quality[sym]["reliabilityScore"], "reliabilityBand": quality[sym]["band"],
                "computedAt": now}}, upsert=True))
            quality_ops.append(UpdateOne(key, {"$set": {**quality[sym], "sector": c["sector"], "periodEnd": pe_dt,
                                                         "methodologyVersion": method["version"]}}, upsert=True))
            previous[sym] = c["raw"]
            if c["basis"] != PRIOR_BASIS or sym not in latest_fy:
                latest_fy[sym] = fy
    db[dbm.ESG_SCORES].bulk_write(score_ops)
    db[dbm.ESG_QUALITY].bulk_write(quality_ops)
    if method_ops:
        db[dbm.ESG_METHODS].bulk_write(method_ops)
    db[dbm.ESG_SCORES].update_many({"methodologyVersion": method["version"]}, {"$set": {"isLatest": False}})
    db[dbm.ESG_SCORES].bulk_write([UpdateOne({"symbol": s, "fiscalYear": fy, "methodologyVersion": method["version"]},
                                             {"$set": {"isLatest": True}}) for s, fy in latest_fy.items()])
    db[dbm.ESG_QUALITY].update_many({}, {"$set": {"isLatest": False}})
    db[dbm.ESG_QUALITY].bulk_write([UpdateOne({"symbol": s, "fiscalYear": fy}, {"$set": {"isLatest": True}})
                                    for s, fy in latest_fy.items()])
    rated = db[dbm.ESG_SCORES].count_documents({"methodologyVersion": method["version"], "isLatest": True, "rated": True})
    return {"companyYears": len(score_ops), "companies": len(latest_fy), "rated": rated, "reportingCycles": years_sorted,
            "methodologyVersion": method["version"]}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    ap = argparse.ArgumentParser(description="ECONEX ESG pipeline (file-based BRSR ingestion and scoring)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("template", help="print a blank CSV transcription template")
    t.add_argument("--symbol", default="SYMBOL")
    t.add_argument("--fy", default="FY25")
    t.add_argument("--period-end", default="2025-03-31")
    c = sub.add_parser("ingest-csv")
    c.add_argument("file", type=Path)
    i = sub.add_parser("inspect-xbrl", help="list every fact in an XBRL file (nothing is stored)")
    i.add_argument("file", type=Path)
    i.add_argument("--out", type=Path)
    x = sub.add_parser("ingest-xbrl", help="load the VERIFIED mapped fields from BRSR XBRL files (a file or a folder)")
    x.add_argument("path", type=Path)
    sub.add_parser("score")
    args = ap.parse_args()

    if hasattr(sys.stdout, "reconfigure"):  # units such as "₹ crore" must survive a Windows console
        sys.stdout.reconfigure(encoding="utf-8")
    method = load_methodology()
    if args.cmd == "template":
        sys.stdout.write(ingest.csv_template(method, args.symbol.upper(), args.fy.upper(), args.period_end))
        return
    if args.cmd == "inspect-xbrl":
        info = ingest.inspect_xbrl(args.file)
        out = open(args.out, "w", newline="", encoding="utf-8") if args.out else sys.stdout
        w = csv.DictWriter(out, fieldnames=["element", "namespace", "context", "periodEnd", "dimensional", "unit", "decimals", "value"])
        w.writeheader()
        w.writerows(info["facts"])
        log.info("%d facts, %d contexts, %d units", len(info["facts"]), len(info["contexts"]), len(info["units"]))
        return

    settings = get_settings()
    uni = load_universe(settings.universe_path)
    db = dbm.get_db()
    if args.cmd == "ingest-csv":
        records, errors = ingest.parse_csv(args.file.read_text(encoding="utf-8"), method, {s.symbol for s in uni.stocks})
        for e in errors:
            log.warning(e)
        if errors:
            log.error("%d row(s) rejected; fix them and re-run (accepted rows are still stored).", len(errors))
        result = store_records(db, records, args.file, "manual_csv", "manual") if records else {"companyYears": 0}
    elif args.cmd == "ingest-xbrl":
        paths = sorted(args.path.glob("*.xml")) if args.path.is_dir() else [args.path]
        names = {s.symbol: None for s in uni.stocks}
        names.update({c["symbol"]: c.get("name") for c in db["companies"].find({"symbol": {"$in": list(names)}},
                                                                               {"symbol": 1, "name": 1})})
        recs, skipped = xbrl_records(paths, names, method, ingest.load_mapping())
        for m in skipped:
            log.warning(m)
        for p, rec in recs:
            for prob in rec["filingProblems"]:
                log.warning("%s %s: %s", rec["symbol"], rec["fiscalYear"], prob)
            store_records(db, {(rec["symbol"], rec["fiscalYear"]): rec}, p, "brsr_xbrl", "xbrl")
        result = {"files": len(paths), "stored": len(recs), "skipped": len(skipped),
                  "fields": sum(len(r["raw"]) for _, r in recs)}
    else:
        result = run_score(db, uni)
    log.info("%s: %s", args.cmd, json.dumps(result, default=str))


if __name__ == "__main__":
    main()
