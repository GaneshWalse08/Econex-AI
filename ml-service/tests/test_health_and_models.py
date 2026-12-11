def test_health_is_public_and_ok(client):
    res = client.get("/ml/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "econex-ml-service"


def test_models_requires_internal_key(client):
    assert client.get("/ml/models/status").status_code == 401
    assert client.get("/ml/models/status", headers={"X-Internal-Key": "wrong-key-xxxxxxxx"}).status_code == 401


def test_models_empty_registry_is_reported_honestly(client, auth):
    res = client.get("/ml/models/status", headers=auth)
    assert res.status_code == 200
    body = res.json()
    assert body["count"] == 0 and body["models"] == []
    assert "No trained models" in body["note"]


def test_models_reads_registry_file(client, auth, write_registry):
    write_registry(
        client.artifacts_dir,
        [{"name": "demo", "version": "1", "task": "test", "stage": "staging", "metrics": {"mae": 0.1}}],
    )
    body = client.get("/ml/models/status", headers=auth).json()
    assert body["count"] == 1
    assert body["models"][0]["name"] == "demo"
