"""Publishes the BRSR passages and their vectors to MongoDB for the research assistant (Module 10).

The assistant runs inside the Node backend, which on a free host has no disk of its own, so the search data built by
`src.ml.greenwashing.train` is copied to the collection `reportpassages`:

    {_id, symbol, fiscalYear, section, text, vec}      vec = 384 signed bytes, round(127 × MiniLM vector)

The backend embeds the question with the same model, all-MiniLM-L6-v2 (backend/src/assistant/search.js).

    python -m src.ml.greenwashing.publish
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from pymongo import ReplaceOne
from pymongo.database import Database

from src.core.config import SERVICE_ROOT
from src.ml.greenwashing.analyzer import _section

COLLECTION = "reportpassages"
SOURCE_DIR = SERVICE_ROOT / "artifacts" / "greenwashing" / "retrieval"
BATCH = 1000


def to_bytes(vectors: np.ndarray) -> np.ndarray:
    return np.clip(np.rint(vectors * 127), -127, 127).astype(np.int8)


def documents(rows: list[dict], vectors: np.ndarray, at: datetime) -> list[dict]:
    """One document per passage. The same text twice in one report is kept once."""
    if len(rows) != len(vectors):
        raise ValueError(f"{len(rows)} passages but {len(vectors)} vectors")
    seen, out = set(), []
    for row, vec in zip(rows, to_bytes(vectors)):
        key = (row["symbol"], row["fiscalYear"], row["text"])
        if key in seen:
            continue
        seen.add(key)
        out.append({"_id": f"{row['symbol']}:{row['fiscalYear']}:{row['passageId'].rsplit('-', 1)[1]}", "symbol": row["symbol"],
                    "fiscalYear": row["fiscalYear"], "section": _section(row["element"]), "text": row["text"],
                    "vec": vec.tobytes(), "publishedAt": at})
    return out


def publish(db: Database, docs: list[dict]) -> dict:
    """Writes every passage, then removes passages of an earlier version. Safe to run again."""
    if not docs:
        raise ValueError("no passages to publish")
    col = db[COLLECTION]
    col.create_index("symbol")
    for i in range(0, len(docs), BATCH):
        col.bulk_write([ReplaceOne({"_id": d["_id"]}, d, upsert=True) for d in docs[i:i + BATCH]], ordered=False)
    removed = col.delete_many({"_id": {"$nin": [d["_id"] for d in docs]}}).deleted_count
    return {"passages": len(docs), "companies": len({d["symbol"] for d in docs}), "removed": removed}


def main() -> None:
    from src.core.db import get_db
    rows = pd.read_parquet(SOURCE_DIR / "passages.parquet").to_dict("records")
    docs = documents(rows, np.load(SOURCE_DIR / "embeddings.npy"), datetime.now(timezone.utc))
    print(json.dumps(publish(get_db(), docs)))


if __name__ == "__main__":
    main()
