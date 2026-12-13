"""ECONEX external data pipeline.

  python -m src.datasets.cli sources                       list sources, licences and access
  python -m src.datasets.cli download [--source ID] [--include-large]
  python -m src.datasets.cli process [--no-db] [--no-dvc]  latest local copies → processed + reports + DB + DVC
  python -m src.datasets.cli run [--include-large] [--no-db] [--no-dvc]   download + process

Nothing is entered by hand and nothing is downloaded from a site whose robots.txt or terms forbid
it (such sources are reported as blocked, with the alternative used).
"""
from __future__ import annotations

import argparse
import csv
import json
import logging
import sys
from collections import Counter
from pathlib import Path

from src.core.config import SERVICE_ROOT
from src.datasets import companies, fetch, reports, tracking
from src.datasets.processors import crosscheck, greenwashing, kit, phddata

log = logging.getLogger("datasets")
REPORTS = fetch.EXTERNAL / "reports"


def files_of(src: dict) -> tuple[dict[str, Path], str | None]:
    """Latest stored copy of every file of a source, and the newest version label."""
    base = fetch.source_dir(src)
    if not base.exists():
        return {}, None
    versions = sorted((v for v in base.iterdir() if v.is_dir() and v.name != "extracted"), key=lambda v: v.stat().st_mtime)
    out: dict[str, Path] = {}
    for v in versions:  # later versions win
        for f in v.iterdir():
            if f.is_file() and not f.name.endswith(".part"):
                out[f.name] = f
    return out, (versions[-1].name if versions else None)


def cmd_download(reg: dict, only: str | None, include_large: bool) -> dict:
    client = fetch.Client(reg["userAgent"])
    result = {}
    for src in reg["sources"]:
        if only and src["id"] != only:
            continue
        rows, line = fetch.download_source(client, src, include_large)
        fetch.append_manifest(rows)
        log.info(line)
        for r in rows:
            if r.status in ("failed", "blocked_robots", "checksum_mismatch"):
                log.warning("  %s %s: %s", r.file, r.status, r.note)
        result[src["id"]] = {"summary": line.split(": ", 1)[1] if ": " in line else line,
                             "files": sum(1 for r in rows if r.status in ("downloaded", "unchanged", "new_version")),
                             "version": next((r.version for r in rows if r.version), None),
                             "note": next((r.note for r in rows if r.note), None)}
    return result


def _write(path: Path, rows: list[dict], fields: list[str]) -> int:
    reports.write_csv(path, rows, fields)
    return len(rows)


def cmd_process(reg: dict, downloads: dict, use_db: bool) -> dict:
    src = {s["id"]: s for s in reg["sources"]}
    P = fetch.PROCESSED
    cmap, ref = companies.load_reference()
    companies.write_map(cmap, P / "company_map.csv")
    log.info("official reference: %d company-years; CIN known for %d companies", len(ref), len(cmap.cin))

    run: dict = {"runAt": fetch.now_utc(), "registryVersion": reg.get("version"), "downloads": {}, "restrictions": []}
    for s in reg["sources"]:
        files, version = files_of(s) if s["kind"] not in ("blocked", "existing") else ({}, None)
        if s["kind"] == "existing":
            files = {p.name: p for p in (SERVICE_ROOT / s["path"]).glob("*.xml")}
        d = downloads.get(s["id"]) or {"summary": "local copy" if files else s["kind"], "files": len(files), "version": version}
        run["downloads"][s["id"]] = {**d, "files": d.get("files") or len(files), "version": d.get("version") or version}
        if s["kind"] == "blocked":
            run["restrictions"].append(f"{s['title']}: {s.get('access')}")
        elif "not allowed" in (s.get("redistribution") or "") or "non-commercial" in (s.get("redistribution") or ""):
            run["restrictions"].append(f"{s['title']}: {s['licence']} ({s['redistribution']})")

    # Phddata: ESG facts + financials
    pf, _ = files_of(src["phddata"])
    esg_rows, esg_stats = ([], {})
    if "brsr_P6.csv.gz" in pf:
        esg_rows, esg_stats = phddata.esg_facts(pf["brsr_P6.csv.gz"], pf.get("brsr_section_A.csv.gz"), cmap, ref)
    fin_rows, fin_stats = phddata.financial_rows([p for n, p in sorted(pf.items()) if n.startswith("fin_")], cmap)
    mine = [r for r in esg_rows if r["symbol"]]
    _write(P / "esg" / "phddata_esg_facts.csv", mine, phddata.ESG_FIELDS)
    _write(P / "financial" / "phddata_financials.csv", fin_rows, phddata.FIN_FIELDS)
    run["esg"] = {"stats": esg_stats, "unitStatus": dict(Counter(r["unitStatus"] for r in mine)),
                  "validation": dict(Counter(r["validation"] for r in mine)),
                  "byYear": dict(sorted(Counter(r["fiscalYear"] for r in mine).items())),
                  "duplicates": sum(1 for r in mine if r["duplicateCandidates"]),
                  "duplicatesDisagree": sum(1 for r in mine if r["duplicatesDisagree"])}
    run["financial"] = fin_stats

    # FY26 cross-checks and external flags
    cf, _ = files_of(src["climate_india"])
    checks, ci_stats = crosscheck.climate_india(cf, cmap, ref)
    ci_stats["agreement"] = dict(Counter(r["agreement"] for r in checks))
    _write(P / "esg" / "crosscheck_fy26.csv", checks, crosscheck.CHECK_FIELDS)
    tf, _ = files_of(src["tigzig_vigil"])
    flags, fl_stats = crosscheck.tigzig_flags(tf, cmap)
    fl_stats["byType"] = dict(Counter(r["issueType"] for r in flags).most_common())
    _write(P / "esg" / "external_dq_flags.csv", flags, crosscheck.FLAG_FIELDS)
    run["crosscheck"], run["flags"] = ci_stats, fl_stats

    # Greenwashing: separate tasks
    gw_rows, notes = [], []
    ef, _ = files_of(src["emerald_data"])
    gw_rows += greenwashing.emerald(ef, src["emerald_data"]["licence"])
    gf, _ = files_of(src["green_claims_zenodo"])
    gw_rows += greenwashing.green_claims(gf, src["green_claims_zenodo"]["licence"])
    bf, _ = files_of(src["climatebert_env_claims"])
    cb, why = greenwashing.climatebert(bf, src["climatebert_env_claims"]["licence"])
    gw_rows += cb
    if why:
        notes.append(f"ClimateBERT: {why}")
    dd = reports.dedupe_text(gw_rows)
    tasks = greenwashing.write_tasks(gw_rows, P / "greenwashing")
    notes.append(f"Exact duplicate texts within a task: {dd['duplicates']}; with a conflicting label: {dd['labelConflicts']} (kept and marked)")
    notes.append("ClimateBERT environmental_claims is CC BY-NC-SA 4.0: non-commercial use only.")
    kf, kver = files_of(src["kit_green_lines"])
    if "kit_green_lines.tar" in kf:
        inv = kit.inventory(kf["kit_green_lines.tar"])
        dest = fetch.EXTERNAL / "extracted" / "kit_green_lines" / (kver or "v")
        tab = kit.extract(kf["kit_green_lines.tar"], dest)
        inv["described"] = kit.describe(tab, dest)
        (fetch.EXTERNAL / "metadata").mkdir(parents=True, exist_ok=True)
        (fetch.EXTERNAL / "metadata" / "kit_green_lines_inventory.json").write_text(json.dumps(inv, indent=2), encoding="utf-8")
        notes.append(f"KIT archive: {inv['files']} files ({inv['bytes'] / 1e6:.0f} MB) extracted safely; "
                     f"{len(tab)} tabular files described in external/metadata/kit_green_lines_inventory.json for label review")
    elif src["kit_green_lines"]["kind"] == "blocked":
        notes.append("KIT 'Reading Between the Green Lines': blocked by the site's robots.txt (see section 7)")
    else:
        notes.append("KIT archive (621 MB) not downloaded yet: run with --include-large")
    run["greenwashing"] = {"tasks": tasks, "notes": notes, **dd}

    # Reports
    cov = reports.coverage(cmap, ref, mine, fin_rows, checks, flags)
    _write(REPORTS / "coverage_company_year.csv", cov, list(cov[0]))
    miss = reports.missing_report(cmap, ref, mine)
    _write(REPORTS / "missing_data.csv", miss, list(miss[0]))
    run["coverage"] = {fy: {"companies": len(cmap.universe),
                            "withOfficial": sum(1 for r in cov if r["fiscalYear"] == fy and r["officialBasis"] != "none"),
                            "withPhddata": sum(1 for r in cov if r["fiscalYear"] == fy and r["phddataFacts"]),
                            "allKeyFieldsVerified": sum(1 for r in cov if r["fiscalYear"] == fy and r["keyFieldsVerified"] == 4)}
                       for fy in reports.YEARS}
    (fetch.EXTERNAL / "metadata").mkdir(parents=True, exist_ok=True)
    (REPORTS / "data_quality_report.md").write_text(reports.quality_markdown(run), encoding="utf-8")
    (fetch.EXTERNAL / "metadata" / "data_dictionary.md").write_text(reports.dictionary_markdown(), encoding="utf-8")
    (fetch.EXTERNAL / "manifests" / "sources.json").write_text(json.dumps(
        {"generatedAt": run["runAt"], "sources": [{**s, "lastRun": run["downloads"].get(s["id"])} for s in reg["sources"]]},
        indent=2, ensure_ascii=False), encoding="utf-8")

    artifacts = [REPORTS / "data_quality_report.md", REPORTS / "coverage_company_year.csv", REPORTS / "missing_data.csv",
                 fetch.EXTERNAL / "metadata" / "data_dictionary.md"]
    try:
        run["tracking"] = tracking.log_run(run, artifacts)
    except Exception as e:  # tracking must not lose a finished run: the JSON record is already written
        run["tracking"] = f"MLflow failed ({type(e).__name__}: {str(e)[:200]}); JSON run record kept"
    if use_db:
        from src.core.db import get_db
        from src.datasets import store
        try:
            run["database"] = store.save(get_db(), reg, run, mine, checks, flags)
        except Exception as e:  # the files and reports are still complete without the database
            run["database"] = f"not written: {type(e).__name__}: {str(e)[:200]}"
    return run


def dvc_version() -> str:
    """Re-hashes the three data folders with DVC so each run is a versioned dataset (the .dvc
    files change and are staged for git). DVC lives in its own venv (.tools/dvc-venv) because its
    dependencies conflict with the ML service's pinned packages."""
    import shutil
    import subprocess
    repo = SERVICE_ROOT.parent
    exe = next((str(p) for p in (repo / ".tools" / "dvc-venv" / "Scripts" / "dvc.exe", repo / ".tools" / "dvc-venv" / "bin" / "dvc")
                if p.exists()), None) or shutil.which("dvc")
    if not exe or not (repo / ".dvc").exists():
        return "DVC not available: data folders not re-versioned"
    out = subprocess.run([exe, "add", "ml-service/data/raw", "ml-service/data/processed", "ml-service/data/external"],
                         cwd=repo, capture_output=True, text=True, timeout=1800)
    return "DVC: data folders versioned (commit the updated .dvc files)" if out.returncode == 0 else f"DVC failed: {out.stderr.strip()[:300]}"


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="ECONEX external dataset pipeline")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("sources")
    d = sub.add_parser("download")
    d.add_argument("--source")
    d.add_argument("--include-large", action="store_true")
    p = sub.add_parser("process")
    p.add_argument("--no-db", action="store_true")
    p.add_argument("--no-dvc", action="store_true")
    r = sub.add_parser("run")
    r.add_argument("--include-large", action="store_true")
    r.add_argument("--no-db", action="store_true")
    r.add_argument("--no-dvc", action="store_true")
    args = ap.parse_args()
    reg = fetch.load_registry()
    if args.cmd == "sources":
        w = csv.writer(sys.stdout)
        w.writerow(["id", "category", "kind", "licence", "redistribution"])
        for s in reg["sources"]:
            w.writerow([s["id"], s["category"], s["kind"], s.get("licence"), s.get("redistribution")])
        return
    downloads = cmd_download(reg, getattr(args, "source", None), args.include_large) if args.cmd in ("download", "run") else {}
    if args.cmd in ("process", "run"):
        run = cmd_process(reg, downloads, not args.no_db)
        log.info("coverage: %s", json.dumps(run["coverage"]))
        log.info("tracking: %s", run["tracking"])
        log.info("database: %s", run.get("database", "skipped (--no-db)"))
        log.info("reports: %s", (REPORTS / "data_quality_report.md").relative_to(SERVICE_ROOT))
        log.info("%s", "DVC skipped (--no-dvc)" if args.no_dvc else dvc_version())


if __name__ == "__main__":
    main()
