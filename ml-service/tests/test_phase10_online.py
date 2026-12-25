"""Phase 10: the public website. What is copied to its database, and what its light service answers with."""
import hashlib
import json
from datetime import datetime, timedelta, timezone

import mongomock
import mongomock.gridfs
import pytest

from src.news import store as news_store
from src.news.providers.base import Article
from src.online import publish, store

mongomock.gridfs.enable_gridfs_integration()
AT = datetime(2026, 12, 18, 9, 0, tzinfo=timezone.utc)


@pytest.fixture()
def dbs():
    client = mongomock.MongoClient(tz_aware=True)
    return client["econex"], client["econex_live"]


def art(provider, title, url, kind="first_seen", at=AT, **kw):
    return Article(provider=provider, provider_id=None, title=title, url=url, domain=url.split("/")[2], published_at=at, timestamp_kind=kind, **kw)


class TestWhatIsCopied:
    def test_personal_data_is_never_on_the_copy_list(self):
        assert not {*publish.COPY, *publish.NEWS} & {*publish.PRIVATE}

    def test_personal_and_undecided_collections_stay_behind(self, dbs, monkeypatch):
        src, dst = dbs
        monkeypatch.setattr(publish, "copy_prices", lambda *_: 0)
        monkeypatch.setattr(publish, "copy_news", lambda *_: {})
        src["companies"].insert_one({"symbol": "TCS"})
        src["surprise"].insert_one({"x": 1})
        for name in publish.PRIVATE:
            src[name].insert_one({"email": "someone@example.test"})
        out = publish.publish(src, dst)
        assert out["notDecided"] == ["surprise"] and dst["companies"].count_documents({}) == 1
        assert not {*publish.PRIVATE, "surprise"} & set(dst.list_collection_names())

    def test_the_local_database_cannot_be_its_own_target(self, dbs):
        with pytest.raises(ValueError):
            publish.publish(dbs[0], dbs[0])

    def test_an_empty_source_never_empties_the_website(self, dbs):
        src, dst = dbs
        dst["companies"].insert_one({"symbol": "TCS"})
        assert publish.copy(src, dst, "companies") == 0 and dst["companies"].count_documents({}) == 1

    def test_only_headlines_gdelt_found_itself_are_copied(self, dbs):
        src, dst = dbs
        news_store.ingest(src, [
            art("gdelt", "Infosys wins a large contract in Europe", "https://www.livemint.com/a"),
            art("finnhub", "Oil falls as supply grows", "https://example.com/oil", "published"),
            art("marketaux", "TCS profit rises sharply in the third quarter", "https://www.moneycontrol.com/tcs", "published", description="Bought text"),
        ], "live")
        news_store.ingest(src, [art("gdelt", "TCS profit rises sharply in third quarter", "https://www.ndtvprofit.com/tcs", at=AT + timedelta(hours=1))], "live")
        assert src["newsitems"].count_documents({"sightings.provider": "gdelt"}) == 2
        src["newsarticles"].update_many({"symbol": "INFY"}, {"$set": {"sentiment": "positive", "sentimentScore": 0.9}})
        publish.copy_news(src, dst)
        items = list(dst["newsitems"].find({}))
        assert len(items) == 2 and all(s["provider"] == "gdelt" for i in items for s in i["sightings"])
        tcs = next(i for i in items if i["title"].startswith("TCS"))
        assert tcs["url"] == "https://www.ndtvprofit.com/tcs" and tcs["description"] is None and tcs["title"] == "TCS profit rises sharply in third quarter"
        assert set(dst["newsarticles"].distinct("source")) == {"gdelt"}
        assert dst["newsarticles"].find_one({"symbol": "INFY"})["sentiment"] == "positive"
        assert publish.copy_news(src, dst)["added"] == 0  # again: nothing twice


class TestModelFiles:
    @pytest.fixture()
    def files(self, tmp_path, monkeypatch):
        class Bucket(store.GridFSBucket):  # mongomock has no client-wide time limit to pass on
            def __init__(self, db, name):
                super().__init__(db, name)
                self._timeout = None
        monkeypatch.setattr(store, "GridFSBucket", Bucket)
        monkeypatch.setitem(store.SETS, "web", ["news_sentiment/a.joblib"])
        (tmp_path / "from" / "news_sentiment").mkdir(parents=True)
        (tmp_path / "from" / "news_sentiment" / "a.joblib").write_bytes(b"model one")
        return tmp_path / "from", tmp_path / "to", tmp_path / "manifest.json"

    def test_a_file_arrives_as_it_was_sent(self, dbs, files):
        root, to, man = files
        store.push(dbs[1], "web", root, man)
        assert store.pull(dbs[1], "web", to, man) == ["news_sentiment/a.joblib"]
        assert (to / "news_sentiment/a.joblib").read_bytes() == b"model one"
        assert store.pull(dbs[1], "web", to, man) == []  # already there

    def test_another_file_than_the_tested_one_is_refused(self, dbs, files):
        root, to, man = files
        store.push(dbs[1], "web", root, man)
        doc = json.loads(man.read_text())
        doc["models"]["news_sentiment/a.joblib"]["sha256"] = hashlib.sha256(b"model two").hexdigest()
        man.write_text(json.dumps(doc))
        with pytest.raises(RuntimeError, match="not the tested file"):
            store.pull(dbs[1], "web", to, man)
        assert not (to / "news_sentiment/a.joblib").exists()

    def test_a_missing_file_says_what_to_do(self, dbs, files):
        root, to, man = files
        store.push(dbs[0], "web", root, man)
        with pytest.raises(FileNotFoundError, match="online.publish"):
            store.pull(dbs[1], "web", to, man)

    def test_the_small_models_are_the_files_that_were_tested(self):
        tested = json.loads((store.SERVICE_ROOT / "config" / "model_versions.json").read_text(encoding="utf-8"))["models"]
        online = store.manifest()
        for rel in store.SETS["web"]:
            assert online[rel]["sha256"] == tested[rel]["sha256"], rel

    @pytest.mark.parametrize("large", [False, True])
    def test_the_news_job_reads_with_the_small_model_until_finbert_is_online(self, tmp_path, monkeypatch, large):
        from src.core.config import get_settings
        from src.ml.common import small_models
        from src.news import sentiment
        models = {"news_sentiment/logistic_regression.joblib": {"sha256": "x", "size": 1}}
        if large:
            models[store.WEIGHTS] = {"sha256": "y", "size": 1}
        man = tmp_path / "online_models.json"
        man.write_text(json.dumps({"models": models, "data": {}}), encoding="utf-8")
        monkeypatch.setattr(store, "MANIFEST", man)
        monkeypatch.setattr(store.has_large, "__defaults__", (man,))
        monkeypatch.setenv("ML_SERVICE_API_KEY", "test-internal-key-1234")
        monkeypatch.setenv("ECONEX_ROLE", "jobs")
        get_settings.cache_clear()
        try:
            assert small_models() is not large
            if not large:  # the label stored with every mood says which model read it
                assert sentiment.chosen() == {"selected": "logistic_regression", "version": sentiment.VERSION}
            monkeypatch.setenv("ECONEX_ROLE", "local")
            get_settings.cache_clear()
            assert small_models() is False
        finally:
            get_settings.cache_clear()


def test_the_website_lists_the_trained_models_from_its_database(tmp_path, monkeypatch):
    from src.core import db as dbm
    from src.core.config import get_settings
    from src.inference.registry import load_registry
    local = tmp_path / "local"
    local.mkdir()
    (local / "registry.json").write_text(json.dumps({"models": [
        {"name": "news-sentiment", "version": "m6-v1.0", "task": "News", "stage": "production", "trained_at": "2026-12-14T21:00:00+00:00", "mlflow_run_id": None, "metrics": {}}]}),
        encoding="utf-8")
    online = mongomock.MongoClient()["econex_live"]
    assert publish.copy_registry(online, local) == 1
    monkeypatch.setenv("ML_SERVICE_API_KEY", "test-internal-key-1234")
    monkeypatch.setenv("ECONEX_ROLE", "web")
    monkeypatch.setattr(dbm, "get_db", lambda: online)
    get_settings.cache_clear()
    try:
        assert [m.name for m in load_registry(tmp_path / "empty")] == ["news-sentiment"]
        monkeypatch.setenv("ECONEX_ROLE", "local")  # the project computer never reads another list than its own file
        get_settings.cache_clear()
        assert load_registry(tmp_path / "empty") == []
    finally:
        get_settings.cache_clear()


class TestLightService:
    @pytest.fixture()
    def light(self, monkeypatch):
        from src.core.config import get_settings
        from src.ml.greenwashing import analyzer
        monkeypatch.setenv("ML_SERVICE_API_KEY", "test-internal-key-1234")
        monkeypatch.setenv("ECONEX_ROLE", "web")
        get_settings.cache_clear()
        analyzer._selected.cache_clear()
        yield analyzer
        get_settings.cache_clear()
        analyzer._selected.cache_clear()

    def test_evidence_is_found_by_keywords_in_the_database(self, light, monkeypatch):
        rows = [{"text": t, "section": "S"} for t in ("We treat waste water at every plant.", "The board met six times.", "Our plants recycle waste water for cooling.")]
        monkeypatch.setattr(light, "_stored_passages", lambda s: rows if s == "AAA" else [])
        got = light.evidence("AAA", ["waste water"], k=2)[0]
        assert len(got) == 2 and all("waste water" in g["text"] for g in got)
        assert light.evidence("BBB", ["waste water"]) == [[]]
        assert light.model_info() == {"claim": "logistic_regression", "greenwashing": "logistic_regression", "retriever": "bm25", "version": light.VERSION, "small": True}

    def test_the_service_starts_without_the_large_libraries(self):
        """The free host installs requirements.txt only. Nothing heavy may be loaded when the service starts."""
        import subprocess
        import sys
        code = ("import sys\nfor m in ('torch','transformers','sentence_transformers','xgboost','pyarrow','mlflow'): sys.modules[m]=None\n"
                "import main\nprint('started')")
        r = subprocess.run([sys.executable, "-c", code], cwd=store.SERVICE_ROOT, capture_output=True, text=True, timeout=120,
                           env={**__import__("os").environ, "ML_SERVICE_API_KEY": "test-internal-key-1234", "ECONEX_ROLE": "web"})
        assert "started" in r.stdout, r.stderr[-800:]


    def test_the_small_news_model_loads_in_another_program_than_the_training_script(self, tmp_path, monkeypatch):
        import sys

        import joblib

        from src.news import sentiment
        main = sys.modules["__main__"]
        monkeypatch.setattr(main, "TfidfLR", sentiment.TfidfLR, raising=False)
        monkeypatch.setattr(sentiment.TfidfLR, "__module__", "__main__")  # as the training script saves it
        joblib.dump(sentiment.TfidfLR(), tmp_path / "m.joblib")
        monkeypatch.delattr(main, "TfidfLR")
        assert isinstance(sentiment._load_small(tmp_path / "m.joblib"), sentiment.TfidfLR)


class TestReadyPortfolios:
    def test_stored_drafts_are_used_only_for_the_table_they_came_from(self, dbs, monkeypatch):
        import pandas as pd

        from src.portfolio import data, stored
        info = pd.DataFrame({"priceDate": [pd.Timestamp("2026-12-18")], "computedAt": [pd.Timestamp(AT)]}, index=["TCS"])
        monkeypatch.setattr(data, "stock_info", lambda db: info)
        monkeypatch.setattr(stored, "build", lambda db, i: ({"drafts": [{"kind": "calm"}], "pricesAsOf": "2026-12-18"}, pd.Series({"TCS": 0.5, "NEW": float("nan")})))
        stored.refresh(dbs[1])
        got = stored.load(dbs[1], info)
        assert got["result"]["drafts"] == [{"kind": "calm"}] and got["returns"] == [{"symbol": "TCS", "value": 0.5}]
        info["computedAt"] = pd.Timestamp(AT + timedelta(days=1))
        assert stored.load(dbs[1], info) is None
