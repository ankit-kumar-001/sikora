# Sikora outage drills

On 27 December 2026, a local test stopped PostgreSQL and FastAPI in turn.
**Node returned HTTP 200 on `/api/health` during both outages.** That endpoint
shows that Express can respond. The [health script](../scripts/health-check.sh)
also checks FastAPI, runs `SELECT 1` and reads the catalog through Express. It
exited with code 1 during each outage and 0 after each recovery.

## PostgreSQL shutdown · 12:20:00 UTC

- **Impact.** `GET /api/all-skills` returned HTTP 500. Both HTTP health
  endpoints still returned 200.
- **Cause.** The drill shut down the database with `pg_ctl`. The independent
  SQL probe failed and the [connection pool](../backend/db/pool.js) logged
  `57P01` when PostgreSQL closed an idle connection.
- **Recovery.** The pool handled the disconnect without terminating Node.
  After PostgreSQL restarted, the SQL probe passed and both the catalog and
  authenticated matching request returned 200.

## FastAPI shutdown · 12:20:01 UTC

- **Impact.** `GET /api/best-matches` returned HTTP 503. The catalog still
  returned 200 and the SQL probe passed.
- **Cause.** The drill stopped Uvicorn. The matcher health endpoint became
  unreachable and the [matching client](../backend/services/matchService.js)
  returned a service-unavailable error.
- **Recovery.** Restarting FastAPI restored its health endpoint and the same
  authenticated request returned 200.

## Reproduce locally

Run as a non-root user with Bash, curl, Node, Python and PostgreSQL tools
(`initdb`, `pg_ctl`, `psql`) on your path. From the repository root, run

```sh
npm ci --prefix backend
python3 -m venv .venv
.venv/bin/python -m pip install -r skill-matching-fastapi/requirements.txt
scripts/drill-postgres.sh --run
```

The [drill](../scripts/drill-postgres.sh) creates a temporary database on a
private Unix socket and a test account. Both HTTP services bind to loopback.
The drill removes its temporary data on exit.

**Remaining risk.** This test starts the HTTP services independently.
In the container, [run.py](../run.py) stops both when either exits. A matcher
crash could therefore interrupt the entire app. Container restart behavior
and [CloudWatch alarm delivery](monitoring.md) require separate verification.

<details>
<summary>Recorded local run (UTC)</summary>

```text
2026-12-27T12:19:59Z Creating isolated lab with pg_ctl (PostgreSQL) 14.20 (Homebrew), Node v24.4.1
Database schema is ready.
2026-12-27T12:20:00Z Baseline
2026-12-27T12:20:00Z check=api status=ok detail=HTTP_200
2026-12-27T12:20:00Z check=matcher status=ok detail=HTTP_200
2026-12-27T12:20:00Z check=database status=ok detail=SELECT_1
2026-12-27T12:20:00Z check=catalog status=ok detail=HTTP_200
2026-12-27T12:20:00Z GET /api/best-matches HTTP_200
2026-12-27T12:20:00Z Stopping lab PostgreSQL
2026-12-27T12:20:00Z check=api status=ok detail=HTTP_200
2026-12-27T12:20:01Z check=matcher status=ok detail=HTTP_200
2026-12-27T12:20:01Z check=database status=failed detail=unavailable
2026-12-27T12:20:01Z check=catalog status=failed detail=HTTP_500
PostgreSQL idle connection lost 57P01
2026-12-27T12:20:01Z Restarting lab PostgreSQL
2026-12-27T12:20:01Z check=api status=ok detail=HTTP_200
2026-12-27T12:20:01Z check=matcher status=ok detail=HTTP_200
2026-12-27T12:20:01Z check=database status=ok detail=SELECT_1
2026-12-27T12:20:01Z check=catalog status=ok detail=HTTP_200
2026-12-27T12:20:01Z GET /api/best-matches HTTP_200
2026-12-27T12:20:01Z Stopping lab FastAPI
2026-12-27T12:20:01Z check=api status=ok detail=HTTP_200
2026-12-27T12:20:01Z check=matcher status=failed detail=unreachable
2026-12-27T12:20:01Z check=database status=ok detail=SELECT_1
2026-12-27T12:20:01Z check=catalog status=ok detail=HTTP_200
2026-12-27T12:20:01Z GET /api/best-matches HTTP_503
2026-12-27T12:20:01Z Restarting lab FastAPI
2026-12-27T12:20:01Z check=api status=ok detail=HTTP_200
2026-12-27T12:20:01Z check=matcher status=ok detail=HTTP_200
2026-12-27T12:20:01Z check=database status=ok detail=SELECT_1
2026-12-27T12:20:01Z check=catalog status=ok detail=HTTP_200
2026-12-27T12:20:01Z GET /api/best-matches HTTP_200
2026-12-27T12:20:01Z Both outages detected and recovered without restarting Node
```

</details>
