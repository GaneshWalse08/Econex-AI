import numpy as np
import pandas as pd

from src.api.market import get_price_loader


def fake_prices(n=400):
    idx = pd.date_range("2024-01-01", periods=n, freq="B")
    rng = np.random.default_rng(3)
    close = 100 + rng.normal(0, 1, n).cumsum()
    return pd.DataFrame({"open": close, "high": close + 1, "low": close - 1, "close": close, "adjClose": close,
                         "volume": 1e5}, index=idx)


def override(client, frame):
    client.app.dependency_overrides[get_price_loader] = lambda: (lambda symbol: frame)


def test_technicals_requires_key(client):
    assert client.post("/ml/stocks/technicals", json={"symbol": "INFY"}).status_code == 401


def test_technicals_payload_shape_and_range(client, auth):
    override(client, fake_prices())
    res = client.post("/ml/stocks/technicals", json={"symbol": "infy", "range": "3M"}, headers=auth)
    assert res.status_code == 200
    body = res.json()
    assert body["symbol"] == "INFY" and body["range"] == "3M"
    assert 55 <= len(body["series"]) <= 70  # ~3 months of business days
    assert body["series"][-1]["sma200"] is not None  # warm-up handled before the visible range
    assert {s["indicator"] for s in body["signals"]} >= {"RSI (speed)", "50-day average", "200-day average"}
    assert "1Y" in body["performance"] and "risk" in body


def test_technicals_404_and_validation(client, auth):
    override(client, pd.DataFrame())
    assert client.post("/ml/stocks/technicals", json={"symbol": "NOPE"}, headers=auth).status_code == 404
    assert client.post("/ml/stocks/technicals", json={"symbol": "INFY", "range": "2Y"}, headers=auth).status_code == 422
    assert client.post("/ml/stocks/technicals", json={"symbol": "$where"}, headers=auth).status_code == 422
