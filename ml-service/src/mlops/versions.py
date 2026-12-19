"""Which exact files and data a model was tested with.

`config/model_versions.json` is committed to git: the SHA-256 of every trained file, plus the DVC hash of the data folders.
If a file later differs from it, the running model is not the tested one.
"""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

from src.core.config import SERVICE_ROOT
from src.ml.common import artifacts_dir, now

MANIFEST = SERVICE_ROOT / "config" / "model_versions.json"
FOLDERS = ("esg_prediction", "greenwashing", "news_sentiment")
SAME, CHANGED, MISSING = "same", "changed", "missing"


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while block := f.read(1 << 20):
            h.update(block)
    return h.hexdigest()


def scan(root: Path) -> dict[str, dict]:
    return {p.relative_to(root).as_posix(): {"sha256": sha256(p), "size": p.stat().st_size}
            for folder in FOLDERS for p in sorted((root / folder).rglob("*")) if p.is_file() and p.name != ".gitignore"}


def data_versions() -> dict[str, dict]:
    """The hashes DVC wrote into the committed .dvc files."""
    out = {}
    for p in sorted((SERVICE_ROOT / "data").glob("*.dvc")):
        text = p.read_text(encoding="utf-8")
        md5, size, n = (re.search(rf"{k}:\s*(\S+)", text) for k in ("md5", "size", "nfiles"))
        out[p.stem] = {"md5": md5.group(1) if md5 else None, "size": int(size.group(1)) if size else None, "files": int(n.group(1)) if n else None}
    return out


def write_manifest(path: Path = MANIFEST, root: Path | None = None) -> dict:
    doc = {"recordedAt": now().isoformat(), "models": scan(root or artifacts_dir()), "data": data_versions()}
    path.write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    return doc


def load_manifest(path: Path = MANIFEST) -> dict | None:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def verify(path: Path = MANIFEST, root: Path | None = None) -> dict:
    """status per folder. A server without the large files says "missing": unknown, not a failure."""
    doc, root = load_manifest(path), root or artifacts_dir()
    if not doc:
        return {"recordedAt": None, "folders": {}}
    folders: dict[str, dict] = {}
    for rel, want in doc["models"].items():
        f, p = folders.setdefault(rel.split("/")[0], {"status": SAME, "files": 0, "bytes": 0, "changed": [], "missing": []}), root / rel
        f["files"] += 1
        f["bytes"] += want["size"]
        if not p.exists():
            f["missing"].append(rel)
        elif p.stat().st_size != want["size"] or sha256(p) != want["sha256"]:
            f["changed"].append(rel)
    for f in folders.values():
        f["status"] = CHANGED if f["changed"] else MISSING if f["missing"] else SAME
    return {"recordedAt": doc["recordedAt"], "folders": folders, "data": doc["data"]}
