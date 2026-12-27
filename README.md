# Sikora

[![CI](https://github.com/ankit-kumar-001/sikora/actions/workflows/ci.yml/badge.svg)](https://github.com/ankit-kumar-001/sikora/actions/workflows/ci.yml)

Sikora is a small peer-to-peer learning community. Members list what they can teach and what they want to learn, discover complementary people, start an exchange, and chat in real time.

The project is intentionally simple:

- **Frontend:** semantic HTML, responsive CSS, and plain browser JavaScript
- **Backend:** Node.js/Express for the REST API, static frontend, and WebSocket chat
- **Storage:** PostgreSQL using readable, parameterized raw SQL
- **Matching:** a small Python/FastAPI service using complementary skill overlap and TF-IDF profile similarity

## Operations and deployment

The [GitHub Actions workflow](.github/workflows/ci.yml) tests the application,
audits dependencies, validates the AWS templates and starts a disposable
Docker Compose stack on Linux. It stops PostgreSQL and verifies detection
and recovery. Only successful pushes to `main` with the three AWS repository
variables set can trigger the EC2 release job.

- [EC2 deployment and cleanup](docs/aws-lab.md) covers the single-host lab and GitHub OIDC.
- [CloudWatch monitoring](docs/monitoring.md) covers logs, service health, CPU and EC2 alarms.
- [Incident reports](docs/incidents.md) include evidence from two local outage drills.

With the Compose stack running, execute `scripts/health-check.sh` from the
repository root. It checks Express, FastAPI, a PostgreSQL query and the
database-backed catalog. Exit codes are 0 for healthy, 1 for a failed probe
and 2 for invalid configuration or a missing command.

## Backend structure

```text
backend/
├── routes/       URL definitions
├── controllers/  HTTP request and response handling
├── services/     Application rules and matching-service calls
├── db/           PostgreSQL connection, schema, and raw SQL
├── middleware/   Authentication and error handling
├── utils/        Password, token, text, and error helpers
├── websocket/    Real-time chat
├── app.js        Express configuration
└── server.js     Server startup only
```

## Run locally with Docker

The easiest option starts PostgreSQL, Node, and FastAPI together:

```sh
docker compose up --build
```

Open [http://localhost:4000](http://localhost:4000). PostgreSQL data is retained in the `sikora_postgres` Docker volume.

Stop the application with:

```sh
docker compose down
```

## Run locally without Docker

Requires Node.js 18 or newer and Python 3.10 or newer.

```sh
cd backend && npm install && cp .env.example .env && cd ..
python3 -m venv .venv
source .venv/bin/activate
pip install -r skill-matching-fastapi/requirements.txt
cd backend && npm run db:migrate && cd ..
python3 run.py
```

Open [http://localhost:4000](http://localhost:4000). Create two accounts with complementary skills to exercise matching and chat.

This option requires a PostgreSQL server matching `DATABASE_URL` in `backend/.env`.

## Alternative deployment on Render

The included `render.yaml` deploys the complete app as one Docker web service on
Render's Free plan. Create a PostgreSQL database on Neon Free and provide its
pooled connection string as `DATABASE_URL` when Render prompts for it. Keep
`DATABASE_SSL=true`; Render generates `JWT_SECRET` automatically. The startup
script runs the database schema migration before starting the Node API and
Python matching service.

To deploy, push this project to a Git repository you control, create a Neon
PostgreSQL project, then create a Blueprint in Render from that repository and
enter Neon’s pooled connection string. Do not commit `backend/.env` or any
database credentials.

Free Render services sleep after 15 minutes without traffic and can take about
a minute to wake. Neon Free has usage limits. Render's free tier does not
require a payment method; without one, services pause instead of charging for
bandwidth overages. Check current provider limits before inviting users.

If you used the older JSON version of Sikora, import that data once after the
schema migration:

```sh
cd backend
npm run db:import-json
```

The import uses plain `INSERT` statements and safely skips rows that already
exist, so it can be run again without duplicating data.

## Development

Run the services separately when developing:

```sh
uvicorn app.main:app --app-dir skill-matching-fastapi --reload
cd backend && npm run dev
```

Frontend files are served directly from `sikora-frontend/`, so refresh the browser after editing them. No frontend build step is needed.

## Verification

```sh
python3 test.py
```

This runs the Node tests, Python matcher tests, and frontend JavaScript syntax
check. `npm test` includes unit tests and a complete integration test. The integration
test creates a temporary PostgreSQL schema, checks the REST API, authentication,
profiles, skills, matching, exchanges, feedback, WebSocket chat, message
persistence, authorization, the real Python matching API, and frontend files,
then removes the temporary schema. Your normal Sikora data is never changed.

Run only one part when debugging:

```sh
cd backend
npm run test:unit
npm run test:integration
```

## Configuration

See `backend/.env.example`. Set `DATABASE_URL` and use a strong `JWT_SECRET` outside local development. Set `DATABASE_SSL=true` for hosted databases such as Neon.

## Main API

- `POST /api/auth/signup`, `POST /api/auth/login`
- `GET/PATCH /api/profile`
- `GET/POST/DELETE /api/skills`
- `GET /api/best-matches`, `GET/POST /api/matches`
- `GET /api/messages/:matchId`
- WebSocket chat at `/ws`

The Python service exposes `POST /matches` and interactive documentation at `http://127.0.0.1:8000/docs`.

Authenticated endpoints use `Authorization: Bearer <token>`. The server derives the current user from that token and does not trust client-supplied identity fields.
