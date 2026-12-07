import pytest

from app import create_app
from model_service import FEATURES
from train import save, synthetic_dataset, train


@pytest.fixture(scope="session")
def model_dir(tmp_path_factory):
    out = tmp_path_factory.mktemp("models")
    bundle, metrics, samples = train(synthetic_dataset(), n_estimators=20)
    save(bundle, metrics, samples, out, "synthetic")
    return out


@pytest.fixture()
def client(model_dir):
    return create_app(str(model_dir)).test_client()


@pytest.fixture()
def empty_client(tmp_path):
    return create_app(str(tmp_path)).test_client()


def test_training_produces_sensible_metrics(model_dir):
    import json
    metrics = json.loads((model_dir / "metrics.json").read_text())
    for key in ("precision", "recall", "f1", "roc_auc", "pr_auc"):
        assert 0.0 <= metrics[key] <= 1.0
    assert metrics["train_rows_after_smote"] > metrics["train_rows"]


def test_health_reports_model(client, empty_client):
    assert client.get("/api/health").get_json() == {"status": "ok", "model_loaded": True}
    assert empty_client.get("/api/health").get_json()["model_loaded"] is False


def test_model_info(client):
    data = client.get("/api/model-info").get_json()
    assert data["features"] == FEATURES
    assert "pr_auc" in data["metrics"]


def test_predict_single_sample(client):
    samples = client.get("/api/samples").get_json()
    res = client.post("/api/predict", json={"transaction": samples["fraud"][0]})
    assert res.status_code == 200
    body = res.get_json()
    assert body["label"] in ("Fraud", "Legitimate")
    assert 0.0 <= body["fraud_probability"] <= 1.0


def test_predict_batch(client):
    samples = client.get("/api/samples").get_json()
    txs = samples["legitimate"] + samples["fraud"]
    res = client.post("/api/predict", json={"transactions": txs})
    assert len(res.get_json()["results"]) == len(txs)


def test_predict_rejects_missing_features(client):
    res = client.post("/api/predict", json={"transaction": {"Amount": 10}})
    assert res.status_code == 400
    assert "missing" in res.get_json()["error"]


def test_predict_rejects_non_numeric(client):
    tx = {f: 0 for f in FEATURES}
    tx["Amount"] = "abc"
    assert client.post("/api/predict", json={"transaction": tx}).status_code == 400


def test_predict_without_model_returns_503(empty_client):
    tx = {f: 0 for f in FEATURES}
    assert empty_client.post("/api/predict", json={"transaction": tx}).status_code == 503


def test_cors_allows_angular_origin(client):
    res = client.get("/api/health", headers={"Origin": "http://localhost:4200"})
    assert res.headers.get("Access-Control-Allow-Origin") == "http://localhost:4200"
