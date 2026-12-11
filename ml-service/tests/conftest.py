import json

import pytest
from fastapi.testclient import TestClient

KEY = "test-internal-key-1234"


@pytest.fixture()
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("ML_SERVICE_API_KEY", KEY)
    monkeypatch.setenv("ML_ARTIFACTS_DIR", str(tmp_path))
    from src.core.config import get_settings

    get_settings.cache_clear()
    from main import create_app

    app = create_app()
    with TestClient(app) as c:
        c.artifacts_dir = tmp_path
        yield c
    get_settings.cache_clear()


@pytest.fixture()
def auth():
    return {"X-Internal-Key": KEY}


@pytest.fixture()
def write_registry():
    def _write(path, models):
        (path / "registry.json").write_text(json.dumps({"models": models}), encoding="utf-8")

    return _write
