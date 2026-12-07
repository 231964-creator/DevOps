"""Loads the trained fraud-detection model and turns transactions into predictions."""
import json
from pathlib import Path

import joblib
import pandas as pd

FEATURES = ["Time"] + [f"V{i}" for i in range(1, 29)] + ["Amount"]
MODEL_FILE = "model.joblib"
METRICS_FILE = "metrics.json"
SAMPLES_FILE = "samples.json"


class ValidationError(ValueError):
    """Raised when a transaction is missing features or has non-numeric values."""


class FraudModel:
    def __init__(self, bundle, metrics=None, samples=None):
        self.model = bundle["model"]
        self.scaler = bundle["scaler"]
        self.threshold = float(bundle.get("threshold", 0.5))
        self.model_name = bundle.get("model_name", type(self.model).__name__)
        self.metrics = metrics or {}
        self.samples = samples or {}

    @classmethod
    def load(cls, model_dir):
        model_dir = Path(model_dir)
        model_path = model_dir / MODEL_FILE
        if not model_path.exists():
            return None
        bundle = joblib.load(model_path)
        metrics = _read_json(model_dir / METRICS_FILE)
        samples = _read_json(model_dir / SAMPLES_FILE)
        return cls(bundle, metrics, samples)

    @staticmethod
    def to_frame(transactions):
        if not isinstance(transactions, list) or not transactions:
            raise ValidationError("Send at least one transaction.")
        rows = []
        for index, tx in enumerate(transactions):
            if not isinstance(tx, dict):
                raise ValidationError(f"Transaction {index} must be a JSON object.")
            missing = [f for f in FEATURES if f not in tx]
            if missing:
                raise ValidationError(f"Transaction {index} is missing: {', '.join(missing)}")
            try:
                rows.append([float(tx[f]) for f in FEATURES])
            except (TypeError, ValueError):
                raise ValidationError(f"Transaction {index} has a non-numeric value.")
        return pd.DataFrame(rows, columns=FEATURES)

    def predict(self, transactions):
        frame = self.to_frame(transactions)
        # Same preprocessing as training: only 'Amount' is standardised.
        frame["Amount"] = self.scaler.transform(frame[["Amount"]]).ravel()
        probabilities = self.model.predict_proba(frame)[:, 1]
        results = []
        for p in probabilities:
            is_fraud = bool(p >= self.threshold)
            results.append({
                "fraud_probability": round(float(p), 4),
                "prediction": int(is_fraud),
                "label": "Fraud" if is_fraud else "Legitimate",
            })
        return results


def _read_json(path):
    path = Path(path)
    if not path.exists():
        return None
    return json.loads(path.read_text())
