# Development workflow

## 1. Agree on one task

Check [current work](ROADMAP.md) and phase prerequisites. Agree on one independently testable outcome, exclusions, measurable criteria, and required checks. Obtain explicit user approval before editing. Keep the roadmap's task, status, and approval state current.

## 2. Implement incrementally

Inspect existing files and preserve unrelated work. Make focused changes within scope. Apply the [security requirements](ARCHITECTURE.md) and update the relevant documentation when approved behavior changes.

For future implementation tasks, follow the [approved architecture](ARCHITECTURE.md). Tool choices do not authorize installation or scaffolding.

- **Dependencies** — Use pnpm Workspaces and Turborepo. Commit the pnpm lockfile (`pnpm-lock.yaml`) and review changes with the affected dependencies. No unapproved dependencies or mandatory external SaaS services.
- **Database** — Generate Drizzle Kit migration files separately from applying them. Commit the files, review the SQL for data loss and workspace impact, and test the migration against a representative PostgreSQL starting state before deployment. Never apply uncontrolled schema changes in production.
- **Deployment** — Use Docker Compose for local development and self-hosted installation. For deployment changes, verify the affected services and production images without assuming hosted accounts or external SaaS.

### Local applications

Use Node.js 24.24.0 and pnpm 11.25.0. From the repository root run `pnpm install --frozen-lockfile`, set [`DATABASE_URL`](#api-connection-and-migrations) in the environment, then run `pnpm dev`. Turbo starts both development servers. Stop them with Ctrl+C. On Windows, if both servers have stopped but Turbo is still waiting for its batch jobs, press Ctrl+C again.

- Open the Dashboard at `http://127.0.0.1:5173/`. Vite proxies `/api` to the local NestJS API. The connection indicator checks API liveness on load, periodically, and on request.
- `GET http://127.0.0.1:3000/api/v1/health` returns `{"status":"ok"}` and an `X-Request-Id` header without querying PostgreSQL. Set `API_PORT` (1–65535) in the shell before startup to change the API and proxy port. The API accepts `LOG_LEVEL` values `debug`, `info` (default), `warn`, or `error`.
- `GET /api/v1/health/ready` runs `SELECT 1` through Drizzle. Expect HTTP 200 and `{"status":"ok"}` on success or a sanitized HTTP 503 with a request ID when unavailable. This checks connectivity only. The API opens connections on demand and drains its pool on shutdown.
- `pnpm build` produces `apps/api/dist` and `apps/dashboard/dist`. Run the built API with `pnpm --filter @livestream-kit/api start`. When serving the static Dashboard, route `/api` to the API on the same origin. Compose currently runs only PostgreSQL.

### Local PostgreSQL

Run these commands from the repository root with Docker Engine running and Docker Compose available. The [Compose file](../compose.yaml) starts PostgreSQL 18 only. It publishes no host port. A future API container can join the internal `database` network and connect to `postgres:5432` using a separate, least-privileged role.

1. Copy [.env.example](../.env.example) to `.env` if it does not already exist. In PowerShell, use `Copy-Item .env.example .env` for a new file.
2. Set `POSTGRES_DB`, `POSTGRES_USER`, and `POSTGRES_PASSWORD`. Choose a database name, a dedicated bootstrap administrator name, and a strong, unique password. Single-quote the password in `.env` to keep dollar signs literal. Shell variables override the file. Keep `.env` private and never commit it.
3. Validate without printing credentials, start the service, and check its status.

```sh
docker compose config --quiet
docker compose up -d --wait postgres
docker compose ps postgres
```

The health check uses `pg_isready` to check TCP readiness. To verify authentication, run the following inside the container from PowerShell or a POSIX shell. Enter the password at the prompt and expect a single row containing `1`.

```sh
docker compose exec postgres sh -c 'psql -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -W -c "SELECT 1"'
```

**Shutdown and persistence** — `docker compose stop postgres` stops the service. `docker compose down` also removes the container and project network. Both retain the named `postgres_data` volume mounted at `/var/lib/postgresql`. Run the startup command again under the same Compose project name to reuse the data. The image initializes credentials only on an empty volume. Editing `.env` does not rotate an existing database password.

**Destructive local reset** — Back up anything you need first. The following removes all volumes managed by this Compose project, permanently deleting the local database. Use only with disposable development data.

```sh
docker compose down --volumes
docker compose up -d --wait postgres
```

### API connection and migrations

Set `DATABASE_URL` in the environment of the API or migration process. The root Compose `.env` does not export variables to the host shell. Use `postgresql://ROLE:ENCODED_PASSWORD@HOST:5432/DATABASE` or the `postgres://` scheme. Percent-encode reserved characters in credentials. Use a dedicated least-privileged API role and supply migration privileges only to the migration command. Missing or malformed URLs stop startup with `INVALID_DATABASE_URL`.

Use `postgres:5432` only from the Compose network. For a host process, use a reachable local PostgreSQL instance or a private development override that publishes the service on loopback only. For example, merge the following into Compose locally and use `127.0.0.1:5432` from the host. Keep the deployment network private.

```yaml
services:
  postgres:
    ports:
      - '127.0.0.1:5432:5432'
```

Run these separately from the repository root. The API never applies migrations at startup.

1. After an approved change to [the schema](../apps/api/src/database/schema.ts), run `pnpm --filter @livestream-kit/api db:generate` offline. Review and version the SQL and metadata under `apps/api/drizzle/`.
2. Against a disposable PostgreSQL database, run `pnpm --filter @livestream-kit/api db:migrate` with the migration role. Repeat to verify no application migration is reapplied. Follow the production review requirements above.
3. To exercise live constraints, set `TEST_DATABASE_URL` to an empty, migrated disposable database and run `pnpm exec vitest run apps/api/test/schema.postgres.test.ts`. The test rolls back its inserts and deletion attempts. It skips when the test URL is absent.

The [initial migration](../apps/api/drizzle/0000_users_and_workspaces.sql) requires a unique, normalized email and a password hash. Drizzle trims and lowercases bound email values. Direct SQL must supply normalized addresses and maintain `updated_at` on updates. A unique, required owner reference allows at most one personal workspace per user and prevents deletion of an owner while the workspace exists.

### First-run setup

**Keep the API and any proxy private until setup finishes.** The first valid request can claim the installation. Use loopback on the host or a private tunnel to the server. Stop older API processes before migrating. The [administrator migration](../apps/api/drizzle/0001_instance_admin.sql) preserves existing accounts and never promotes one automatically.

1. `GET /api/v1/setup/status` returns HTTP 200 and `{"setupRequired":true}` on an empty installation. After setup the value is `false`. If users already exist without a designated administrator, both setup endpoints return HTTP 409. Preserve the data for deliberate administrator recovery.
2. Send only `email` and `password` as JSON to `POST /api/v1/setup/initialize`. Use a valid email (up to 254 characters after normalization) and a nonblank password of 15–128 Unicode code points. Spaces in passwords are preserved. Argon2id uses 64 MiB, three passes, one lane and a fresh salt.
3. HTTP 201 with `{"setupRequired":false}` confirms the user, administrator reference and workspace committed together. The single administrator row locks setup across restarts. A competing or repeated request receives HTTP 409. There is no reset endpoint. The API database role only needs SELECT and INSERT on `instance_admin`. Reserve destructive privileges for the database administrator.

`POST /api/v1/auth/register` returns HTTP 410 Gone. Setup creates no session and needs no email verification, SMTP or external identity service.

The API admits up to five initialization attempts per direct peer IP and 60 total per rolling minute before returning HTTP 429. Limits apply after body parsing, reset on process restart and ignore forwarded headers. Clients behind one reverse proxy share its limit. Keep request bodies and database bind parameters out of logs.

### Root quality commands

Run these checks from the repository root. Turbo orchestrates workspace builds and type checks. ESLint, Prettier, and Vitest run across the repository.

| Command | Purpose |
| --- | --- |
| `pnpm typecheck` | Check tooling and workspace TypeScript including declarations. The API uses Node types, the Dashboard uses browser types and JSX, and shared source uses ES2024 without platform globals. |
| `pnpm lint` | Apply ESLint recommended rules and the TypeScript preset for TypeScript files. Warnings fail the check. |
| `pnpm format:check` / `pnpm format` | Check formatting or write fixes. Project documentation and the generated lockfile are excluded. |
| `pnpm test` | Run Vitest once across `apps/*` and `packages/*`. An empty suite fails. |

**Promise checks** — ESLint checks for floating promises in API and Dashboard source and tests and shared source. It also flags bare `Promise.reject(...)` statements, async promise executors, and values returned from executors.

**Turbo workspace discovery** — `pnpm workspace:list` uses Turbo 2.11.17. Its [pnpm detector](https://github.com/vercel/turborepo/blob/v2.11.17/crates/turborepo-repository/src/package_manager/pnpm.rs#L42-L50) groups pnpm 9 and later under `pnpm9`. This is a compatibility label. Both Turbo and pnpm 11.25.0 discovered the same four workspaces with lockfile format 9.0. Check the running version with `pnpm --version`.

## 3. Test and record evidence

- **Documentation** — Check all links and compare scope, platform order, decision status, and approval rules across documents.
- **Automated tests** — Match coverage to changed behavior. Use Vitest for unit tests, NestJS Testing for backend integration tests, and Playwright for browser end-to-end tests. Cover success, failure, and applicable security cases. Run focused checks and affected regressions after changes.
- **Access boundaries** — Where affected, test cross-workspace denial, widget isolation and revocation, rate limits, and secret masking in logs and errors.
- **Mocked integrations** — Use simulated responses and events for repeatable automated integration tests. Label these results as mocked.
- **Actual platform verification** — Exercise the agreed workflow against the target platform. Record the platform, steps, expected result, and observed result separately. Mocked results cannot satisfy this check.
- **Check results** — Record passes and failures. Explicitly report every blocked, unavailable, or skipped check, its reason, and the remaining verification gap. Failed or outstanding required checks prevent completion.

### Pull request checks

For implementation, require GitHub Actions checks for build, lint, type-check, tests, and dependency security audits on pull requests. Use Dependabot to propose dependency updates. Review and test those changes under the same rules. These repository checks are independent of the self-hosted runtime.

## 4. Independent Codex Code Review

For code changes, submit the full change, approved criteria, and test evidence to Codex Code Review independently of the author. Self-review cannot satisfy this requirement.

1. Request review of scope, correctness, security, test coverage, and regression risks.
2. Record findings and resolve blocking issues. Rerun affected automated and regression tests after fixes. Submit the revised change for independent review again.
3. Record the final review outcome. An unavailable review or unresolved blocking finding prevents completion.

## 5. Report and stop

Inspect all changed files and follow the [reporting requirements](../AGENTS.md). Identify any unmet criteria or pending review. Stop for explicit user acceptance. A passing review cannot authorize the next task.

## 6. Close the phase

Map each phase criterion to evidence from accepted tasks. Keep the phase open until all criteria are met and the user explicitly approves closure. Record that approval in the roadmap. Obtain separate user approval before starting another task.
