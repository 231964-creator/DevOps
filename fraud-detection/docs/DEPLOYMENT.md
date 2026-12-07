# Reproducibility and Deployment (research-paper subsection draft)

## Software architecture
The fraud-detection model from our study is exposed through a three-part application. An **Angular 22**
single-page frontend runs in the browser. It has an input form with every feature in the dataset (Time, V1–V28, Amount), buttons that fill in real legitimate or fraud transactions from the test split, and an import for a pasted CSV row. It sends REST/JSON requests to a **Flask 3.1.3** backend.
The backend loads the trained **Random Forest (100 trees) trained on SMOTE-balanced data**, together
with the `StandardScaler` fitted on the training `Amount` values. It returns a fraud label and a
probability for each transaction. The training pipeline from the notebook is kept as a script
(`backend/train.py`). It uses the same 80/20 stratified split, applies scaling and SMOTE to the
training split only, and fixes `random_state=42`.

## Technologies
Python 3.11, scikit-learn 1.9.1, imbalanced-learn 0.14.2, pandas 3.1.2, Flask 3.1.3 + Flask-CORS 6.0.5,
gunicorn, Angular 22 / TypeScript on Node.js, Docker and Docker Compose, Git/GitHub, and GitHub Actions.
All Python packages are pinned in `requirements.txt`, and npm packages are locked in `package-lock.json`.

## Container configuration
- `backend/Dockerfile`: `python:3.11-slim`, installs the pinned requirements, copies only the
  source files, and serves the API with gunicorn on port 5000.
- `frontend/Dockerfile`: `node:26-alpine`, runs `npm ci`, and serves Angular on port 4200.
- `.dockerignore` files leave the dataset, models, virtual environments, `node_modules` and Git
  metadata out of the build context.
- `compose.yaml` starts both services and mounts `models/` read-only into the backend. It uses a
  health check on both services: the frontend starts only after the API answers, and `--wait` blocks until the UI has compiled. An optional `trainer` profile
  re-trains the model inside the same image.

## Repository
https://github.com/231964-creator/DevOps (folder `fraud-detection/`). The 150 MB dataset is not
committed. Its source is the ULB/Worldline Credit Card Fraud dataset (Kaggle `mlg-ulb/creditcardfraud`).

## CI workflow
`.github/workflows/fraud-detection-ci.yml` runs on every push and pull request to `main` that changes
the project. It has three jobs: (1) flake8 and pytest for the API, (2) the Angular production build
and unit tests, and (3) `docker compose build`, starting the stack, and an HTTP smoke test that
checks a known fraud sample is classified as fraud.

## Verification evidence
| Evidence | Result |
|---|---|
| Training on the full dataset (284,807 rows) | Precision 0.8265, Recall 0.8265, F1 0.8265, ROC-AUC 0.9692, PR-AUC 0.8706 (identical to the notebook) |
| `docker compose ps` | `fraud-backend` Up (healthy) on 5000, `fraud-frontend` Up (healthy) on 4200 (`docs/compose-ps.txt`) |
| UI → API request | Fraud sample classified as Fraud (p = 0.99), legitimate sample as Legitimate (p = 0.00) (`docs/screenshots/`) |
| GitHub Actions | See the Actions tab: all three jobs green |

## Issues encountered and resolutions
| Issue | Resolution |
|---|---|
| The notebook first fitted `StandardScaler` on all data before splitting, which leaks test-set statistics. | The script fits the scaler on the training split only (the same fix as the team's `improvements` branch). The metrics were unchanged to 4 decimals. |
| The Angular dev server in Docker (`--host 0.0.0.0`) rejected `Host: localhost:4200`. | Added `allowedHosts` to the `serve` options in `angular.json`. |
| Flask's JSON output sorted the feature keys alphabetically (`V1, V10, V11…`). | Set `app.json.sort_keys = False`. |
| The first CI run failed: the smoke test called the UI before the Angular dev server had finished compiling. | Added a health check to the frontend service so that `docker compose up --wait` waits for it, and added retries to the curl call. |
| Docker Hub rate limit (HTTP 429) when pulling `node:26-alpine`. | Retried after a short wait. |

## What this workflow does not show
A green CI build shows that the images build, the tests pass, and the API answers in a clean
environment. It is **not** evidence of model accuracy beyond the reported test split, of
production readiness, of public deployment, or of continuous deployment. The frontend runs the Angular
development server, there is no authentication, and the model is not re-trained in CI.
