"""Train the credit-card fraud model (script version of the semester notebook).

Pipeline, kept the same as the notebook:
  1. Load creditcard.csv (ULB / Worldline dataset), X = all columns except 'Class'.
  2. Stratified 80/20 train/test split, random_state=42.
  3. Standardise 'Amount' (StandardScaler). Here the scaler is fitted on the training
     split only, so no test-set statistics leak into training.
  4. SMOTE on the training split only (random_state=42).
  5. RandomForestClassifier(n_estimators=100, random_state=42) - the notebook's best
     model by PR-AUC.
  6. Evaluate on the untouched test split and save the model, metrics and samples.

Usage:
  python train.py --data ../data/creditcard.csv --out ../models
  python train.py --synthetic --out ../models     # tiny fake dataset, for CI smoke tests
"""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from imblearn.over_sampling import SMOTE
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (accuracy_score, average_precision_score, confusion_matrix,
                             f1_score, precision_score, recall_score, roc_auc_score)
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

from model_service import FEATURES, METRICS_FILE, MODEL_FILE, SAMPLES_FILE

RANDOM_STATE = 42


def synthetic_dataset(n_rows=4000, fraud_rate=0.02, seed=RANDOM_STATE):
    """Random data with the same columns as creditcard.csv. Not for real evaluation."""
    rng = np.random.default_rng(seed)
    data = {"Time": rng.uniform(0, 172800, n_rows)}
    y = (rng.random(n_rows) < fraud_rate).astype(int)
    for i in range(1, 29):
        data[f"V{i}"] = rng.normal(0, 1, n_rows) + y * (2.5 if i in (4, 11, 14) else 0)
    data["Amount"] = rng.gamma(2, 40, n_rows)
    data["Class"] = y
    return pd.DataFrame(data)


def train(df, n_estimators=100):
    X = df[FEATURES].copy()
    y = df["Class"].astype(int)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=RANDOM_STATE, stratify=y)
    raw_test = X_test.copy()

    scaler = StandardScaler()
    X_train["Amount"] = scaler.fit_transform(X_train[["Amount"]]).ravel()
    X_test["Amount"] = scaler.transform(X_test[["Amount"]]).ravel()

    X_res, y_res = SMOTE(random_state=RANDOM_STATE).fit_resample(X_train, y_train)

    model = RandomForestClassifier(n_estimators=n_estimators, random_state=RANDOM_STATE, n_jobs=-1)
    model.fit(X_res, y_res)

    y_pred = model.predict(X_test)
    y_prob = model.predict_proba(X_test)[:, 1]
    tn, fp, fn, tp = confusion_matrix(y_test, y_pred).ravel()
    metrics = {
        "model": "Random Forest (SMOTE)",
        "n_estimators": n_estimators,
        "train_rows": int(len(X_train)),
        "train_rows_after_smote": int(len(X_res)),
        "test_rows": int(len(X_test)),
        "test_fraud_cases": int(y_test.sum()),
        "accuracy": round(accuracy_score(y_test, y_pred), 4),
        "precision": round(precision_score(y_test, y_pred, zero_division=0), 4),
        "recall": round(recall_score(y_test, y_pred), 4),
        "f1": round(f1_score(y_test, y_pred), 4),
        "roc_auc": round(roc_auc_score(y_test, y_prob), 4),
        "pr_auc": round(average_precision_score(y_test, y_prob), 4),
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }

    # A few untouched test transactions the UI can use as examples.
    samples = {
        "legitimate": _examples(raw_test[(y_test == 0) & (y_pred == 0)], 3),
        "fraud": _examples(raw_test[(y_test == 1) & (y_pred == 1)], 3),
    }
    bundle = {"model": model, "scaler": scaler, "threshold": 0.5,
              "model_name": metrics["model"], "features": FEATURES}
    return bundle, metrics, samples


def _examples(frame, n):
    return [{k: round(float(v), 6) for k, v in row.items()} for _, row in frame.head(n).iterrows()]


def save(bundle, metrics, samples, out_dir, source):
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    metrics = {**metrics, "dataset": source,
               "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    joblib.dump(bundle, out / MODEL_FILE, compress=3)
    (out / METRICS_FILE).write_text(json.dumps(metrics, indent=2))
    (out / SAMPLES_FILE).write_text(json.dumps(samples, indent=2))
    return metrics


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data", default="../data/creditcard.csv")
    parser.add_argument("--out", default="../models")
    parser.add_argument("--n-estimators", type=int, default=100)
    parser.add_argument("--synthetic", action="store_true",
                        help="train on a small random dataset (CI smoke test only)")
    args = parser.parse_args()

    if args.synthetic:
        df, source = synthetic_dataset(), "synthetic (CI smoke test, not real results)"
    else:
        df, source = pd.read_csv(args.data), Path(args.data).name
    print(f"Loaded {len(df)} rows from {source}")
    bundle, metrics, samples = train(df, args.n_estimators)
    metrics = save(bundle, metrics, samples, args.out, source)
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
