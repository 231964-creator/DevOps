import os

from flask import Flask, jsonify, request
from flask_cors import CORS

from model_service import FEATURES, FraudModel, ValidationError


def create_app(model_dir=None):
    app = Flask(__name__)
    app.json.sort_keys = False  # keep Time, V1..V28, Amount in dataset order
    origins = os.environ.get("CORS_ORIGINS", "http://localhost:4200").split(",")
    # Allow the Angular origin (browser) to call this API
    CORS(app, origins=origins)

    model_dir = model_dir or os.environ.get("MODEL_DIR", "models")
    app.config["MODEL"] = FraudModel.load(model_dir)

    def model():
        return app.config["MODEL"]

    @app.route("/")
    def home():
        return jsonify({"message": "Credit Card Fraud Detection API"})

    @app.route("/api/health")
    def health():
        return jsonify({"status": "ok", "model_loaded": model() is not None})

    @app.route("/api/model-info")
    def model_info():
        if model() is None:
            return _no_model()
        return jsonify({"model": model().model_name, "features": FEATURES,
                        "threshold": model().threshold, "metrics": model().metrics})

    @app.route("/api/samples")
    def samples():
        if model() is None:
            return _no_model()
        return jsonify(model().samples)

    @app.route("/api/predict", methods=["POST"])
    def predict():
        if model() is None:
            return _no_model()
        body = request.get_json(silent=True)
        if not isinstance(body, dict):
            return jsonify({"error": "Send a JSON body with 'transaction' or 'transactions'."}), 400
        single = "transaction" in body
        transactions = [body["transaction"]] if single else body.get("transactions")
        try:
            results = model().predict(transactions)
        except ValidationError as exc:
            return jsonify({"error": str(exc)}), 400
        return jsonify(results[0] if single else {"results": results})

    return app


def _no_model():
    return jsonify({"error": "Model not loaded. Train it first (see README)."}), 503


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=os.environ.get("FLASK_DEBUG") == "1")
