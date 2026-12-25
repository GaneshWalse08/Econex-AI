"""Trained model files for the online copy, kept in the online database (GridFS, bucket `modelfiles`).

The free hosts have no disk of their own and the repository is public, so the files travel through the private database.
`config/online_models.json` is committed: a file is used only if its SHA-256 is the one written there.

  web    the small tested models the website answers with: logistic regressions, about 3 MB
  jobs   FinBERT for the news job, with its numbers stored in half precision (219 MB instead of 438 MB)
"""
from __future__ import annotations

import hashlib
import json
import tempfile
from pathlib import Path

from gridfs import GridFSBucket, NoFile

from src.core.config import SERVICE_ROOT
from src.ml.common import now

MANIFEST = SERVICE_ROOT / "config" / "online_models.json"
BUCKET = "modelfiles"
WEIGHTS = "news_sentiment/finbert/model.safetensors"
SETS = {
    "web": ["news_sentiment/logistic_regression.joblib", "greenwashing/claim_logistic_regression.joblib", "greenwashing/gw_logistic_regression.joblib"],
    "jobs": ["news_sentiment/selected.json", *(f"news_sentiment/finbert/{f}" for f in ("config.json", "econex.json", "tokenizer.json", "tokenizer_config.json")), WEIGHTS],
}


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def half_precision(path: Path) -> bytes:
    """The same weights with 16 instead of 32 bits each. FinBert.load turns them back into 32 bits."""
    import torch
    from safetensors.torch import load_file, save
    return save({k: v.to(torch.float16) if v.is_floating_point() else v for k, v in load_file(path).items()}, metadata={"format": "pt"})


def manifest(path: Path = MANIFEST) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))["models"]


def has_large(path: Path = MANIFEST) -> bool:
    """True once FinBERT has been put in the online database (python -m src.online.publish models --set jobs)."""
    return path.exists() and WEIGHTS in manifest(path)


def push(db, which: str, root: Path, path: Path = MANIFEST) -> dict:
    """Uploads one set and writes its hashes to the manifest. Older uploads of the same file are removed after the new one is in."""
    doc = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"models": {}, "data": {}}
    bucket = GridFSBucket(db, BUCKET)
    for rel in SETS[which]:
        data = half_precision(root / rel) if rel == WEIGHTS else (root / rel).read_bytes()
        sha = digest(data)
        old = list(bucket.find({"filename": rel}))
        if not any(o.metadata.get("sha256") == sha for o in old):
            bucket.upload_from_stream(rel, data, metadata={"sha256": sha})
        for o in old:
            if o.metadata.get("sha256") != sha:
                bucket.delete(o._id)
        doc["models"][rel] = {"sha256": sha, "size": len(data)}
    doc["recordedAt"] = now().isoformat()
    path.write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    return {rel: doc["models"][rel]["size"] for rel in SETS[which]}


def pull(db, which: str, root: Path, path: Path = MANIFEST) -> list[str]:
    """Downloads the files of one set that are not there yet. A file with another SHA-256 is refused."""
    want, bucket, got = manifest(path), GridFSBucket(db, BUCKET), []
    for rel in SETS[which]:
        to, sha = root / rel, want.get(rel, {}).get("sha256")
        if to.exists() and digest(to.read_bytes()) == sha:
            continue
        try:
            data = bucket.open_download_stream_by_name(rel).read()
        except NoFile as e:
            raise FileNotFoundError(f"{rel} is not in the online database: run python -m src.online.publish models") from e
        if digest(data) != sha:
            raise RuntimeError(f"{rel} is not the tested file: its SHA-256 differs from {path.name}")
        to.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=to.parent, delete=False) as f:
            f.write(data)
        Path(f.name).replace(to)
        got.append(rel)
    return got
