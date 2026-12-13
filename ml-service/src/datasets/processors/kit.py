"""KIT 'Reading Between the Green Lines' archive: safe inventory and extraction.

The .tar stays untouched in raw/. Members are listed first; extraction uses Python's 'data'
filter (no absolute paths, no '..', no links outside the folder, no device files) and a size cap.
Tabular files are then described (columns, row counts) so a person can confirm which column is
the annotation before any labels are used; nothing is relabelled automatically.
"""
from __future__ import annotations

import csv
import tarfile
from collections import Counter
from pathlib import Path

MAX_TOTAL = 5 * 1024 ** 3
TABULAR = (".csv", ".tsv", ".json", ".jsonl", ".xlsx")


def inventory(tar_path: Path) -> dict:
    with tarfile.open(tar_path) as tf:
        members = tf.getmembers()
    files = [m for m in members if m.isfile()]
    return {"members": len(members), "files": len(files), "bytes": sum(m.size for m in files),
            "byExtension": dict(Counter(Path(m.name).suffix.lower() or "(none)" for m in files).most_common(20)),
            "tabular": [{"name": m.name, "bytes": m.size} for m in files if m.name.lower().endswith(TABULAR)][:200]}


def extract(tar_path: Path, dest: Path) -> list[Path]:
    """Extracts once into dest (skipped when dest already holds files). Returns tabular files."""
    if not (dest.exists() and any(dest.rglob("*"))):
        with tarfile.open(tar_path) as tf:
            total = sum(m.size for m in tf.getmembers() if m.isfile())
            if total > MAX_TOTAL:
                raise ValueError(f"archive expands to {total / 1e9:.1f} GB, above the cap")
            dest.mkdir(parents=True, exist_ok=True)
            tf.extractall(dest, filter="data")
    return sorted(p for p in dest.rglob("*") if p.is_file() and p.suffix.lower() in TABULAR)


def describe(paths: list[Path], root: Path) -> list[dict]:
    out = []
    for p in paths:
        info = {"file": str(p.relative_to(root)), "bytes": p.stat().st_size}
        if p.suffix.lower() in (".csv", ".tsv"):
            try:
                with open(p, encoding="utf-8-sig", newline="") as fh:
                    r = csv.reader(fh, delimiter="\t" if p.suffix.lower() == ".tsv" else ",")
                    info["columns"] = next(r, [])[:40]
                    info["rows"] = sum(1 for _ in r)
            except (UnicodeDecodeError, csv.Error) as e:
                info["error"] = str(e)[:200]
        out.append(info)
    return out
