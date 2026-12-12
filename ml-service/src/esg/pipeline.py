"""ESG job: BRSR files → esgmetrics → (reliability, score) → esgdataquality / esgscores.

CLI (run from ml-service/):
  python -m src.esg.pipeline template --symbol TCS --fy FY25 --period-end 2025-03-31 > tcs.csv
  python -m src.esg.pipeline ingest-csv data/raw/brsr/transcribed.csv
  python -m src.esg.pipeline inspect-xbrl data/raw/brsr/TCS_FY25.xml [--out facts.csv]
  python -m src.esg.pipeline ingest-xbrl data/raw/brsr/TCS_FY25.xml --symbol TCS --fy FY25 --period-end 2025-03-31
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
from src.esg import ingest
from src.esg.metrics import derive_indicators, load_methodology
from src.esg.reliability import assess, unit_outliers
from src.esg.scoring import score_year
from src.fundamentals.pipeline import SOURCE as FUNDAMENTALS_SOURCE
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


def _revenue_fallback(db: Database) -> dict[tuple[str, str], float]:
    """Consolidated revenue (₹ crore) from our statements, used only when the BRSR revenue is missing."""
    out = {}
    for d in db[dbm.FUNDAMENTALS].find({"source": FUNDAMENTALS_SOURCE, "currency": "INR"},
                                      {"symbol": 1, "fiscalYear": 1, "raw.revenue": 1}):
        rev = (d.get("raw") or {}).get("revenue")
        if rev:
            out[(d["symbol"], d["fiscalYear"])] = rev / 1e7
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

    by_year: dict[str, list[dict]] = defaultdict(list)
    for m in metrics:
        raw = dict(m.get("raw") or {})
        basis = "BRSR (as reported in the filing)"
        if raw.get("revenueCr") is None and (m["symbol"], m["fiscalYear"]) in revenue_fb:
            raw["revenueCr"] = revenue_fb[(m["symbol"], m["fiscalYear"])]
            basis = ("Consolidated revenue from annual statements (Yahoo). BRSR figures are often standalone, "
                     "so intensities may look lower than they really are.")
        elif raw.get("revenueCr") is None:
            basis = None
        by_year[m["fiscalYear"]].append({
            "symbol": m["symbol"], "sector": sectors[m["symbol"]], "fiscalYear": m["fiscalYear"],
            "periodEnd": _as_date(m.get("periodEnd")), "raw": raw, "indicators": derive_indicators(raw),
            "assurance": m.get("assurance"), "sourceType": m.get("sourceType"), "revenueBasis": basis})

    def fy_key(fy: str) -> int:
        return int(fy[2:]) if fy[2:].isdigit() else -1

    years_sorted = sorted(by_year, key=fy_key)
    previous: dict[str, dict] = {}
    now = datetime.now(timezone.utc)
    score_ops, quality_ops = [], []
    latest_fy: dict[str, str] = {}
    for fy in years_sorted:
        companies = by_year[fy]
        outliers = unit_outliers(companies, method["reliability"]["unitOutlierZ"])
        unit_checked = sum(1 for c in companies if any(c["indicators"].get(k) for k in ("ghgIntensity", "energyIntensity"))) >= 5
        quality = {c["symbol"]: assess(c, method, today, previous.get(c["symbol"]), outliers.get(c["symbol"]), unit_checked)
                   for c in companies}
        scores = score_year(companies, method, {s: (q["freshnessFactor"] if q["freshnessFactor"] is not None else 1.0)
                                                for s, q in quality.items()})
        for c in companies:
            sym = c["symbol"]
            key = {"symbol": sym, "fiscalYear": fy}
            pe = c["periodEnd"]
            pe_dt = datetime(pe.year, pe.month, pe.day, tzinfo=timezone.utc) if pe else None
            score_ops.append(UpdateOne({**key, "methodologyVersion": method["version"]}, {"$set": {
                **scores[sym], "sector": c["sector"], "periodEnd": pe_dt, "indicators": c["indicators"],
                "revenueBasis": c["revenueBasis"], "assurance": c["assurance"] or "none",
                "reliabilityScore": quality[sym]["reliabilityScore"], "reliabilityBand": quality[sym]["band"],
                "computedAt": now}}, upsert=True))
            quality_ops.append(UpdateOne(key, {"$set": {**quality[sym], "sector": c["sector"], "periodEnd": pe_dt,
                                                         "methodologyVersion": method["version"]}}, upsert=True))
            previous[sym] = c["indicators"]
            latest_fy[sym] = fy
    db[dbm.ESG_SCORES].bulk_write(score_ops)
    db[dbm.ESG_QUALITY].bulk_write(quality_ops)
    db[dbm.ESG_SCORES].update_many({"methodologyVersion": method["version"]}, {"$set": {"isLatest": False}})
    db[dbm.ESG_SCORES].bulk_write([UpdateOne({"symbol": s, "fiscalYear": fy, "methodologyVersion": method["version"]},
                                             {"$set": {"isLatest": True}}) for s, fy in latest_fy.items()])
    db[dbm.ESG_QUALITY].update_many({}, {"$set": {"isLatest": False}})
    db[dbm.ESG_QUALITY].bulk_write([UpdateOne({"symbol": s, "fiscalYear": fy}, {"$set": {"isLatest": True}})
                                    for s, fy in latest_fy.items()])
    rated = db[dbm.ESG_SCORES].count_documents({"methodologyVersion": method["version"], "isLatest": True, "rated": True})
    return {"companyYears": len(score_ops), "companies": len(latest_fy), "rated": rated, "fiscalYears": years_sorted,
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
    x = sub.add_parser("ingest-xbrl", help="load the VERIFIED mapped fields from an XBRL file")
    x.add_argument("file", type=Path)
    x.add_argument("--symbol", required=True)
    x.add_argument("--fy", required=True)
    x.add_argument("--period-end", required=True)
    x.add_argument("--assurance", choices=sorted(ingest.ASSURANCE))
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
        mapping = ingest.load_mapping()
        rec, notes = ingest.xbrl_record(args.file, args.symbol, args.fy, date.fromisoformat(args.period_end), mapping,
                                        method, args.assurance)
        for n in notes:
            log.warning(n)
        if not rec["raw"]:
            log.error("No field was read. Is config/brsr_xbrl_mapping.json filled in and verified?")
            return
        result = store_records(db, {(rec["symbol"], rec["fiscalYear"]): rec}, args.file, "xbrl", "xbrl")
    else:
        result = run_score(db, uni)
    log.info("%s: %s", args.cmd, json.dumps(result, default=str))


if __name__ == "__main__":
    main()
