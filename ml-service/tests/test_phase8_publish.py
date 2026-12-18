"""Module 10: publishing the report passages the research assistant searches."""
from datetime import datetime, timezone

import mongomock
import numpy as np
import pytest

from src.ml.greenwashing.publish import COLLECTION, documents, publish, to_bytes

AT = datetime(2026, 12, 18, tzinfo=timezone.utc)


def rows(n, symbol="AAA"):
    return [{"symbol": symbol, "fiscalYear": "FY26", "element": "AntiCorruptionOrAntiBriberyPolicyExplanatoryTextBlock",
             "passageId": f"{symbol}-{i}", "text": f"Passage number {i}"} for i in range(n)]


def unit(n, dim=384):
    v = np.random.default_rng(0).normal(size=(n, dim)).astype("float32")
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def test_bytes_keep_the_order_of_similarity():
    v = unit(200)
    q = v[0] + 0.3 * v[1]
    exact, stored = v @ q, to_bytes(v).astype("float32") @ q / 127
    assert np.abs(exact - stored).max() < 0.02
    assert list(np.argsort(-exact)[:2]) == list(np.argsort(-stored)[:2]) == [0, 1]


def test_documents_are_readable_and_not_repeated():
    r = rows(3)
    r[2]["text"] = r[1]["text"]
    docs = documents(r, unit(3), AT)
    assert [d["_id"] for d in docs] == ["AAA:FY26:0", "AAA:FY26:1"]
    assert len(docs[0]["vec"]) == 384
    assert "ExplanatoryTextBlock" not in docs[0]["section"] and " " in docs[0]["section"]


def test_mismatched_files_are_refused():
    with pytest.raises(ValueError):
        documents(rows(3), unit(2), AT)


def test_publishing_again_replaces_and_cleans_up(monkeypatch):
    db = mongomock.MongoClient().db
    # mongomock does not accept this pymongo version's bulk operations: apply them one by one instead
    monkeypatch.setattr(type(db[COLLECTION]), "bulk_write",
                        lambda self, ops, ordered=True: [self.replace_one(o._filter, o._doc, upsert=o._upsert) for o in ops])
    publish(db, documents(rows(3), unit(3), AT))
    out = publish(db, documents(rows(2), unit(2), AT))
    assert out == {"passages": 2, "companies": 1, "removed": 1}
    assert db[COLLECTION].count_documents({}) == 2
    with pytest.raises(ValueError):
        publish(db, [])
