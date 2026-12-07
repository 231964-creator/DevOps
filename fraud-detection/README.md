# Credit Card Fraud Detection – Lab 13 Exercise

The semester project (`../Untitled5.ipynb`) packaged as a reproducible full-stack application:
Angular frontend → Flask REST API → Random Forest + SMOTE model, containerized with Docker,
run with Docker Compose, and checked by GitHub Actions CI.

The research problem, dataset, model and evaluation method are unchanged from the notebook.
`backend/train.py` is the notebook's pipeline as a script (same split, scaling, SMOTE and
Random Forest settings, `random_state=42`), and it reproduces the notebook's results.

```
fraud-detection/
├── backend/                 Flask API + training script
│   ├── app.py               REST API (/api/health, /api/model-info, /api/samples, /api/predict)
│   ├── model_service.py     Loads the model, validates input, runs predictions
│   ├── train.py             Notebook pipeline as a script
│   ├── tests/               pytest tests (run in CI)
│   ├── requirements.txt     Pinned runtime packages
│   ├── Dockerfile, .dockerignore
├── frontend/                Angular 22 UI
│   ├── src/app/             app.ts, app.html, fraud-api.service.ts, app.spec.ts
│   ├── Dockerfile, .dockerignore
├── models/                  Trained model (model.joblib), metrics.json, samples.json
├── data/                    creditcard.csv goes here (NOT in Git, 150 MB)
├── compose.yaml
└── docs/                    DEPLOYMENT.md (research-paper subsection), screenshots
```

## Architecture

```
Browser (host)
  ├── http://localhost:4200  → fraud-frontend container (Angular dev server)
  └── http://localhost:5000  → fraud-backend container (Flask + gunicorn)
                                   └── /app/models (mounted read-only from ./models)
```

The Angular code runs in the browser on the host, so it calls Flask at `localhost:5000`
(the published port), not at the Compose service name. Flask-CORS allows
`http://localhost:4200`.

### API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | `{"status":"ok","model_loaded":true}` |
| GET | `/api/model-info` | Model name, feature list, threshold, test-set metrics |
| GET | `/api/samples` | Example legitimate and fraud transactions from the test split |
| POST | `/api/predict` | Body `{"transaction": {Time, V1..V28, Amount}}` or `{"transactions": [...]}` → `{"label","fraud_probability","prediction"}` |

`Amount` is sent raw. The API applies the same `StandardScaler` that was fitted during training.

## Model results (test split, 56,962 transactions, 98 fraud)

| Precision | Recall | F1 | ROC-AUC | PR-AUC |
|---|---|---|---|---|
| 0.8265 | 0.8265 | 0.8265 | 0.9692 | 0.8706 |

The confusion matrix is TN 56,847, FP 17, FN 17, TP 81. These match the notebook's Random Forest row.

## Run it

### 1. Locally, without Docker (PowerShell)

```powershell
cd fraud-detection\backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python app.py                      # API on http://localhost:5000
```
In a second terminal:
```powershell
cd fraud-detection\frontend
npm install
ng serve                           # UI on http://localhost:4200
```

### 2. With Docker Compose

```powershell
cd fraud-detection          # NOT the repo root
docker compose down         # (stops this app if already running)
docker compose up --build          # or: docker compose up -d --build
docker compose ps
docker compose down
```
Open http://localhost:4200. The page has a form with every field from `creditcard.csv`:
**Amount**, **Time** and **V1–V28**. You can:
- click **Fill legitimate example** or **Fill fraud example** to load a real transaction from the test set,
- open **Paste a row from creditcard.csv** and paste a line from the dataset (with Class, the page also shows whether the model was right), or
- type the values in yourself.

Then click **2. Check transaction**. The page shows Fraud or Legitimate, the fraud probability, and a history of recent checks.

> **Run this from the `fraud-detection` folder.** The `docker compose up` in the repo root starts
> the Lab 13 *Hello* demo instead, which shows only a heading and one button.

Stop the Hello app from Lab 13 first (`docker compose down` in the repo root), because both use ports 4200 and 5000.

### 3. Re-train the model (optional)

Download `creditcard.csv` (Kaggle `mlg-ulb/creditcardfraud`) into `fraud-detection/data/`, then run:
```powershell
docker compose --profile train run --rm trainer
```
Or, without Docker: `cd backend; python train.py --data ../data/creditcard.csv --out ../models`.

### Tests

```powershell
cd backend;  pip install -r requirements-dev.txt; flake8 .; pytest -v
cd frontend; ng test --watch=false
```

## CI – `.github/workflows/fraud-detection-ci.yml`

This workflow runs on pushes to `main` and on pull requests to `main` that change `fraud-detection/**`:
1. **Flask API**: flake8 syntax/style check and 9 pytest tests. The tests train a small model on synthetic data and test every endpoint, input validation and CORS.
2. **Angular**: `npm ci`, a production build, and 6 unit tests (form fields, sample fill, CSV-row import, validation, and a mocked call to the API).
3. **Docker**: `docker compose build` and `docker compose up --wait`. It then calls `/api/health` and
   `/api/predict` with a fraud sample (it must return `Fraud`), checks that the UI serves, and runs `docker compose down`.

It does **not** push images to a registry, deploy anywhere, or re-train on the real dataset.

## Secrets and data kept out of Git and images
- `data/creditcard.csv` is listed in `.gitignore`, and `*.csv` and `data` are listed in `.dockerignore`.
- The model is mounted into the container at run time and not copied into the image.
- The project uses no API keys or passwords, and `.env` files are ignored.
