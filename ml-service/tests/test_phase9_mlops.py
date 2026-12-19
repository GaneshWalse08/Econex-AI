"""Phase 9: quality gate, drift, file versions and the daily check. Made-up numbers."""
import json
from datetime import datetime, timedelta, timezone

import mongomock
import numpy as np
import pytest

from src.mlops import cards, check, drift, gate, versions

AT = datetime(2026, 12, 19, 14, 0, tzinfo=timezone.utc)


def m4(target, model, mae, **kw):
    return {"module": "M4", "task": "esg_prediction", "target": target, "targetKind": "log_amount", "model": model, "modelLabel": model, "metrics": {"mae": {"mean": mae, "std": 0.1}}, **kw}


def mood(model, test, twitter, selected=False):
    return {"module": "M6", "task": "news_sentiment", "target": "sentiment", "model": model, "modelLabel": model, "selected": selected, "version": "m6", "mlflowRunId": "a" * 32,
            "trainedAt": AT, "results": {"test": {"macroF1": test, "accuracy": test, "n": 100}, "twitter": {"macroF1": twitter, "n": 50}}}


def m9(model, vol, p=None, ret_p=None):
    vs = {"vsEqual": {"volatility": {"p": p}, "returnPerRisk": {"pHolm": ret_p}}} if p is not None else {}
    return {"module": "M9", "task": "portfolio", "target": "backtest", "model": model, "results": {"all": {"volatility": vol, "worstFall": -0.3}, **vs}, "data": {"from": "2018-01-01", "to": "2026-12-16"}}


def by_key(rows):
    return {e["key"]: e for e in gate.entries(rows)}


class TestGate:
    def test_a_model_passes_only_when_it_beats_the_simple_method(self):
        assert by_key([mood("finbert", 0.8, 0.6, True), mood("vader", 0.5, 0.4)])["news_sentiment"]["gate"] == "passed"
        assert by_key([mood("finbert", 0.5, 0.6, True), mood("vader", 0.5, 0.4)])["news_sentiment"]["gate"] == "failed"  # equal is not better

    def test_no_stored_test_is_not_a_pass_and_not_in_use(self):
        out = gate.entries([])
        assert len(out) == 15 and {e["gate"] for e in out} == {"not_tested"} and not any(e["inUse"] for e in out)

    def test_a_used_model_that_failed_is_a_problem_an_unused_one_is_not(self):
        rows = [mood("finbert", 0.4, 0.6, True), mood("vader", 0.5, 0.4),
                m4("water", "linear", 0.7, bestLearned=True, beatsBaselines=False, usedForEstimates=False), m4("water", "sector_median", 0.6, isBaseline=True)]
        assert gate.problems(gate.entries(rows)) == ["news_sentiment"]

    def test_a_lower_error_alone_is_not_enough_for_esg_prediction(self):
        rows = [m4("E", "xgboost", 14.1, bestLearned=True, beatsBaselines=False, usedForEstimates=False), m4("E", "sector_median", 14.9, isBaseline=True)]
        e = by_key(rows)["esg_e"]
        assert (e["gate"], e["ours"], e["simple"], e["inUse"]) == ("failed", 14.1, 14.9, False)

    def test_the_calmest_mix_is_judged_on_its_swings_and_the_return_is_reported_separately(self):
        e = by_key([m9("min_risk", 0.127, 0.0, 0.21), m9("equal", 0.176)])["portfolio"]
        assert (e["gate"], e["returnProven"]) == ("passed", False)
        assert by_key([m9("min_risk", 0.127, 0.2, 0.01), m9("equal", 0.176)])["portfolio"]["gate"] == "failed"
        assert by_key([m9("min_risk", 0.2, 0.0, 0.01), m9("equal", 0.176)])["portfolio"]["gate"] == "failed"

    def test_one_broken_limit_fails_the_recommendations(self):
        rec = [{"module": "M8", "task": "recommendation", "model": m, "selected": m == "hybrid", "results": {"fit": f, "limitBreaks": b, "lists": 500}} for m, f, b in (("hybrid", 70, 0.002), ("largest", 56, 0.4))]
        assert by_key(rec)["recommendation"]["gate"] == "failed"
        rec[0]["results"]["limitBreaks"] = 0.0
        assert by_key(rec)["recommendation"]["gate"] == "passed"

    def test_registering_a_failed_model_as_production_is_refused(self, monkeypatch, tmp_path):
        from src.ml import common
        monkeypatch.setattr(common, "artifacts_dir", lambda: tmp_path)
        common.register("a", "v1", "t", {"f1": 0.4}, None, passed=False)
        common.register("b", "v1", "t", {"f1": 0.9}, None, passed=True)
        stages = {m["name"]: m["stage"] for m in json.loads((tmp_path / "registry.json").read_text())["models"]}
        assert stages == {"a": "experimental", "b": "production"}


class TestDrift:
    rng = np.random.default_rng(1)

    def test_the_same_kind_of_data_is_the_same_also_in_small_samples(self):
        flagged = sum(drift.numbers(self.rng.normal(size=400), self.rng.normal(size=60))["status"] in ("slight", "changed") for _ in range(200))
        assert flagged <= 4  # 1% level: about 2 by chance

    def test_a_shift_is_found(self):
        r = drift.numbers(self.rng.normal(size=400), self.rng.normal(1.0, size=200))
        assert r["status"] == "changed" and r["psi"] > 0.25 and r["p"] < 0.01

    def test_categories(self):
        ref = {"good": 400, "neutral": 400, "bad": 200}
        assert drift.categories(ref, {"good": 41, "neutral": 38, "bad": 21})["status"] == "same"
        out = drift.categories(ref, {"good": 10, "neutral": 85, "bad": 5})
        assert out["status"] == "changed" and out["now"]["neutral"] == 0.85
        assert drift.categories(ref, {"good": 5})["status"] == "too_few"

    def test_missing_values_are_left_out_never_counted_as_zero(self):
        r = drift.numbers([1.0, None, float("nan")] * 40, [1.0] * 40)
        assert (r["nThen"], r["nNow"], r["then"]) == (40, 40, 1.0)
        assert drift.numbers([1.0] * 40, [None] * 40)["status"] == "too_few"

    def test_a_stored_sample_reports_how_many_values_it_stands_for(self):
        ref = check.sample(self.rng.normal(size=2118))
        assert len(ref["values"]) == 400 and drift.numbers(ref, self.rng.normal(size=100))["nThen"] == 2118

    def test_a_difference_that_could_be_chance_is_called_unsure_not_the_same(self):
        assert [drift.verdict(v, p) for v, p in ((0.05, 0.001), (0.17, 0.04), (0.17, 0.001), (0.3, 0.001), (0.3, 0.5))] == ["same", "unsure", "slight", "changed", "unsure"]

    def test_psi_by_hand(self):
        assert drift.psi([50, 50], [80, 20]) == pytest.approx(0.3 * np.log(1.6) + (-0.3) * np.log(0.4))


class TestVersions:
    def make(self, tmp_path):
        root = tmp_path / "artifacts"
        (root / "news_sentiment").mkdir(parents=True)
        (root / "news_sentiment" / "m.bin").write_bytes(b"tested")
        path = tmp_path / "v.json"
        versions.write_manifest(path, root)
        return root, path

    def test_the_tested_file_a_changed_file_and_a_missing_file(self, tmp_path):
        root, path = self.make(tmp_path)
        state = lambda: versions.verify(path, root)["folders"]["news_sentiment"]["status"]  # noqa: E731
        assert state() == "same"
        (root / "news_sentiment" / "m.bin").write_bytes(b"tEsted")  # the same size
        assert state() == "changed"
        (root / "news_sentiment" / "m.bin").unlink()
        assert state() == "missing"

    def test_the_committed_list_covers_every_model_folder_and_the_data(self):
        doc = versions.load_manifest()
        assert {k.split("/")[0] for k in doc["models"]} == set(versions.FOLDERS)
        assert set(doc["data"]) == {"raw", "processed", "external"} and all(d["md5"] for d in doc["data"].values())
        assert doc["data"] == versions.data_versions()  # the .dvc files were not changed without recording the models again


class TestCheck:
    def db(self, price_age=1):
        db = mongomock.MongoClient(tz_aware=True).db
        day = AT - timedelta(days=price_age)
        db.modelevaluations.insert_many([mood("finbert", 0.8, 0.6, True), mood("vader", 0.5, 0.4)])
        db.historicalprices.insert_many([{"meta": {"symbol": "^NSEI"}, "date": day - timedelta(days=i), "close": 100.0 + (i % 7), "adjClose": 100.0} for i in range(400)])
        db.newsruns.insert_one({"status": "completed", "startedAt": AT - timedelta(hours=3)})
        db.recommendationfeatures.insert_many([{"symbol": f"S{i}", "priceDate": day, "vol": 20 + i, "worstFall": -i, "pe": None, "marketCap": 1e9 + i, "esgScore": 50 + i} for i in range(40)])
        db.financialfundamentals.insert_one({"isLatest": True, "asOf": AT - timedelta(days=3)})
        db.esgscores.insert_one({"isLatest": True, "rated": True, "periodEnd": datetime(2026, 3, 31)})
        db.newsarticles.insert_many([{"relation": "about", "title": "one two three", "sentiment": "neutral", "seenAt": AT, "pNegative": 0.1, "pNeutral": 0.8, "pPositive": 0.1} for _ in range(40)])
        return db

    def run(self, tmp_path, db, **kw):
        root = tmp_path / "a"
        for f in versions.FOLDERS:
            (root / f).mkdir(parents=True, exist_ok=True)
        versions.write_manifest(tmp_path / "v.json", root)
        return check.run(db, at=AT, manifest=tmp_path / "v.json", **kw)

    def test_a_healthy_day_is_stored_once_and_can_be_saved_as_is(self, tmp_path):
        import bson
        db = self.db()
        doc = self.run(tmp_path, db)
        assert (doc["status"], doc["attention"], doc["errors"]) == ("ok", [], {})
        self.run(tmp_path, db)
        assert db.modelchecks.count_documents({}) == 1 and db.modelchecks.find_one({})["_id"] == "2026-12-19"
        bson.encode(doc)  # plain numbers only: MongoDB refuses numpy ones, the test database does not
        assert {i["what"]: i["status"] for i in doc["inputs"]}["pe"] == "too_few"

    def test_old_prices_are_reported(self, tmp_path):
        doc = self.run(tmp_path, self.db(price_age=9))
        assert doc["status"] == "look" and {a["key"] for a in doc["attention"]} == {"prices", "recommendations"}

    def test_a_failing_part_is_reported_and_the_rest_still_runs(self, tmp_path, monkeypatch):
        monkeypatch.setattr(check, "freshness", lambda *_: 1 / 0)
        doc = self.run(tmp_path, self.db())
        assert doc["errors"]["freshness"].startswith("ZeroDivisionError") and len(doc["jobs"]) == 15
        assert doc["attention"] == [{"kind": "unchecked", "key": "freshness"}] and doc["status"] == "look"

    def test_a_used_model_without_a_passed_test_is_a_problem(self, tmp_path):
        db = self.db()
        db.modelevaluations.update_one({"model": "finbert"}, {"$set": {"results.test.macroF1": 0.3}})
        assert self.run(tmp_path, db)["status"] == "problem"

    def test_old_checks_are_removed(self, tmp_path):
        db = self.db()
        db.modelchecks.insert_one({"_id": "2026-01-01", "checkedAt": AT - timedelta(days=200)})
        self.run(tmp_path, db)
        assert [d["_id"] for d in db.modelchecks.find()] == ["2026-12-19"]

    def test_the_job_runs_through_the_api(self, client, auth, monkeypatch, tmp_path):
        from src.core import db as dbm
        db = self.db()
        monkeypatch.setattr(dbm, "get_db", lambda: db)
        res = client.post("/ml/ingest/market/model_check", headers=auth).json()
        assert res["status"] == "completed" and res["result"]["jobs"] == 15 and db.modelchecks.count_documents({}) == 1


def test_smaller_companies_are_compared_by_the_nearest_tested_ones():
    size = {f"L{i}": float(i) for i in range(10, 40)} | {"E1": 11.0, "E2": 12.0, "E3": float("nan")}
    factor = {f"L{i}": 10.0 if i < 20 else 0.5 for i in range(10, 40)}
    out = check.similar_energy(size, factor, ["E1", "E2", "E3"])
    assert (out["asSmall"], out["n"], out["otherN"]) == (2, 10, 20)
    assert out["timesOff"] == pytest.approx(10) and out["otherTimesOff"] == pytest.approx(2)  # 0.5 = two times too low


def test_model_cards_show_the_stored_numbers_and_cover_every_job():
    assert sorted(k for c in cards.CARDS.values() for k in c["jobs"]) == sorted(e["key"] for e in gate.entries([]))
    text = cards.render(cards.CARDS["news-sentiment"], by_key([mood("finbert", 0.8, 0.6, True), mood("vader", 0.5, 0.4)]))
    assert "| 0.800 | 0.500 (word list) | higher | passed | yes | `aaaaaaaa` |" in text and "ours 0.600, simple method 0.400" in text
    assert "not stored" in cards.render(cards.CARDS["news-impact"], by_key([]))
