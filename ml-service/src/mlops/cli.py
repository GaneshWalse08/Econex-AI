"""Basic MLOps from the command line.

  python -m src.mlops.cli check [--no-db]   # the daily check; exit code 1 when a used model failed its test or a file changed
  python -m src.mlops.cli version           # DVC-version data and models, record every model file's SHA-256 (after training)
  python -m src.mlops.cli reference         # record the data the models were tested on (after training)
  python -m src.mlops.cli cards             # write docs/models/*.md from the stored results
  python -m src.mlops.cli runs              # the tracked MLflow runs, newest first
"""
from __future__ import annotations

import argparse
import json
import logging
import shutil
import subprocess
import sys

from src.core.config import SERVICE_ROOT


def dvc_add(full: bool = False) -> str:
    """Data folders are copied into the DVC cache. The trained models (about 1 GB) get a version hash only, unless --full."""
    repo = SERVICE_ROOT.parent
    exe = next((str(p) for p in (repo / ".tools/dvc-venv/Scripts/dvc.exe", repo / ".tools/dvc-venv/bin/dvc") if p.exists()), None) or shutil.which("dvc")
    if not exe:
        return "DVC is not installed (ml-service/requirements-dvc.txt): not versioned"
    from src.mlops.versions import FOLDERS
    for extra, paths in (([], [f"ml-service/data/{d}" for d in ("raw", "processed", "external")]),
                         ([] if full else ["--no-commit"], [f"ml-service/artifacts/{f}" for f in FOLDERS])):
        r = subprocess.run([exe, "add", *extra, *paths], cwd=repo, capture_output=True, text=True, timeout=1800)
        if r.returncode:
            return f"DVC failed: {r.stderr.strip()[-300:]}"
    return "DVC: data and models versioned (commit the updated .dvc files)"


def runs() -> list[dict]:
    import sqlite3
    path = SERVICE_ROOT / "mlflow.db"
    if not path.exists():
        return []
    with sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True) as c:
        rows = c.execute("select e.name, r.name, r.status, datetime(r.start_time/1000,'unixepoch'), r.run_uuid, (select count(*) from latest_metrics m where m.run_uuid=r.run_uuid) "
                         "from runs r join experiments e on e.experiment_id=r.experiment_id order by r.start_time desc").fetchall()
    return [dict(zip(("experiment", "run", "status", "startedAt", "id", "metrics"), r)) for r in rows]


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="ECONEX model checks")
    ap.add_argument("what", choices=["check", "version", "reference", "cards", "runs"])
    ap.add_argument("--no-db", action="store_true", help="check: do not store the result")
    ap.add_argument("--full", action="store_true", help="version: also copy the trained models into the DVC cache")
    a = ap.parse_args()
    if a.what == "runs":
        for r in runs():
            print(f"{r['startedAt']}  {r['experiment']:<34} {r['run']:<34} {r['status']:<9} {r['metrics']:>4} metrics  {r['id']}")
        return 0
    from src.mlops import check, versions
    if a.what == "version":
        said = dvc_add(a.full)
        print(said)
        doc = versions.write_manifest()
        print(f"{len(doc['models'])} model files recorded in {versions.MANIFEST.relative_to(SERVICE_ROOT)}")
        return 0 if said.startswith("DVC: ") else 1
    from src.core.db import get_db
    db = get_db()
    if a.what == "reference":
        print(json.dumps(check.build_reference(db)))
        return 0
    if a.what == "cards":
        from src.mlops import cards
        print("\n".join(str(p) for p in cards.write(db)))
        return 0
    doc = check.run(db, write=not a.no_db)
    print(json.dumps(check.summary(doc), indent=1, default=str))
    return 1 if doc["status"] == "problem" else 0


if __name__ == "__main__":
    raise SystemExit(main())
