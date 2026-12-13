"""Database integration: new collections only. The scored esgmetrics/esgscores are not touched;
using an external value in a score needs an explicit methodology decision first.

  datasetsources     one document per registered source (licence, access, last version, counts)
  esgexternalfacts   Phddata facts and FY26 cross-checks, each with its validation verdict
  esgexternalflags   external data-quality flags (internal use; not exposed by any API)
"""
from __future__ import annotations

from datetime import datetime, timezone

from pymongo import ReplaceOne, UpdateOne
from pymongo.database import Database

SOURCES, FACTS, FLAGS = "datasetsources", "esgexternalfacts", "esgexternalflags"


def ensure_indexes(db: Database) -> None:
    db[SOURCES].create_index("sourceId", unique=True)
    db[FACTS].create_index([("source", 1), ("kind", 1), ("symbol", 1), ("fiscalYear", 1), ("field", 1)], unique=True)
    db[FACTS].create_index([("symbol", 1), ("fiscalYear", 1)])
    db[FLAGS].create_index([("source", 1), ("symbol", 1), ("periodEnd", 1), ("field", 1), ("issueType", 1)], unique=True)


def _clean(d: dict) -> dict:
    return {k: v for k, v in d.items() if v is not None and v != ""}


def save(db: Database, registry: dict, run: dict, esg: list[dict], checks: list[dict], flags: list[dict]) -> dict:
    ensure_indexes(db)
    now = datetime.now(timezone.utc)
    src_ops = []
    for s in registry["sources"]:
        d = run["downloads"].get(s["id"], {})
        src_ops.append(UpdateOne({"sourceId": s["id"]}, {"$set": _clean({
            "sourceId": s["id"], "title": s["title"], "category": s["category"], "kind": s["kind"],
            "homepage": s.get("homepage"), "licence": s.get("licence"), "redistribution": s.get("redistribution"),
            "role": s.get("role"), "access": s.get("access"), "lastRunAt": now, "lastStatus": d.get("summary"),
            "lastVersion": d.get("version"), "files": d.get("files")})}, upsert=True))
    db[SOURCES].bulk_write(src_ops)
    fact_ops = []
    for r in esg:
        if r["symbol"]:
            doc = _clean({**r, "kind": "pdf_table_fact", "updatedAt": now})
            fact_ops.append(ReplaceOne({"source": r["source"], "kind": "pdf_table_fact", "symbol": r["symbol"],
                                        "fiscalYear": r["fiscalYear"], "field": r["field"]}, doc, upsert=True))
    for r in checks:
        doc = _clean({**r, "kind": "parser_crosscheck", "updatedAt": now})
        fact_ops.append(ReplaceOne({"source": r["source"], "kind": "parser_crosscheck", "symbol": r["symbol"],
                                    "fiscalYear": r["fiscalYear"], "field": r["field"]}, doc, upsert=True))
    if fact_ops:
        db[FACTS].bulk_write(fact_ops, ordered=False)
    flag_ops = [ReplaceOne({"source": r["source"], "symbol": r["symbol"], "periodEnd": r["periodEnd"], "field": r["field"],
                            "issueType": r["issueType"]}, _clean({**r, "updatedAt": now}), upsert=True) for r in flags]
    if flag_ops:
        db[FLAGS].bulk_write(flag_ops, ordered=False)
    return {"sources": len(src_ops), "facts": len(fact_ops), "flags": len(flag_ops)}
