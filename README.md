# DevOps – Lab 13: Angular + Flask + Docker + GitHub Actions

> **Lab exercise (semester project):** the Credit Card Fraud Detection app is in
> [`fraud-detection/`](fraud-detection/README.md). Its research-paper deployment subsection is in
> [`fraud-detection/docs/DEPLOYMENT.md`](fraud-detection/docs/DEPLOYMENT.md).

Full-stack "Hello" application from the Lab 13 manual: an Angular 22 frontend calls a
Flask 3.1.3 REST API, both are containerized with Docker, run together with Docker
Compose, and are built automatically by a GitHub Actions CI workflow.

```
DevOps/
├── frontend/                     Angular 22 app (port 4200)
│   ├── Dockerfile
│   └── .dockerignore
├── backend/                      Flask API (port 5000)
│   ├── app.py
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .dockerignore
├── compose.yaml                  Runs both services together
├── .github/workflows/docker-build.yml   CI: builds both images
├── .gitignore
└── docs/                         Verification evidence (screenshots, compose ps)
```

## Architecture

Browser (host) → `http://localhost:4200` (Angular dev server in `hello-frontend` container)
Browser (host) → `http://localhost:5000/api/hello` (Flask in `hello-backend` container)

The browser calls Flask at `localhost:5000`, not at the Compose service name `backend`,
because the request is made by JavaScript running on the host, which cannot resolve
Docker service names. Flask-CORS allows the origin `http://localhost:4200`.

| Endpoint | Response |
|---|---|
| `GET /` | `{"message": "Welcome to the Flask Backend!"}` |
| `GET /api/hello` | `{"message": "Hello from Flask Backend!", "status": "success"}` |

## Run locally (without Docker)

Backend (PowerShell):
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python app.py
```

Frontend (second terminal):
```powershell
cd frontend
npm install
ng serve        # or: npm start
```
Open http://localhost:4200 and click **Connect to Flask Backend**.

## Run with Docker Compose

```powershell
docker compose up --build        # attached, Ctrl+C to stop
docker compose up -d             # background
docker compose ps
docker compose logs -f
docker compose down
```

## CI – GitHub Actions

`.github/workflows/docker-build.yml` runs on every push to `main` and every pull
request targeting `main`. It checks out the repo on `ubuntu-latest` and runs
`docker compose build`.

What it does **not** do: run a test suite, push images to a registry, or deploy.
A green check proves the images build on a clean machine, nothing more.

## Verification evidence

- `docs/screenshots/angular-flask-docker.png` – Angular page (in Docker) after clicking the button, showing the Flask response.
- `docs/screenshots/flask-api-hello.png` – `/api/hello` JSON response from the Flask container.
- `docs/compose-ps.txt` – `docker compose ps` output: both containers `Up`, ports `4200:4200` and `5000:5000`.
- Angular unit tests (`ng test --watch=false`): 2 passed. `ng build`: success.

## Issues found and how they were resolved

| Issue | Cause | Fix |
|---|---|---|
| Frontend container returned `Header "host" with value "localhost:4200" is not allowed` | Angular 22's SSR dev server only trusts the `--host` value (`0.0.0.0`) by default, so requests to `localhost:4200` were rejected as a possible SSRF. The manual's steps don't cover this. | Added `"allowedHosts": ["localhost", "127.0.0.1"]` to the `serve` options in `frontend/angular.json`. |
| Default unit test failed after editing `app.html` | Generated spec expected `Hello, frontend` and had no `HttpClient` provider. | Updated `app.spec.ts` to provide `provideHttpClient()` and check the new heading. |

## Limits of the current setup

- Angular runs with the development server (`ng serve`) inside the container, not a production build behind a web server.
- Flask runs with `debug=True` on the built-in development server.
- The API URL `http://localhost:5000` is hard-coded in `app.ts`.
- `depends_on` orders container start-up but does not wait for Flask to be ready.
