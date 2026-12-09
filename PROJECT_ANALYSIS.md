# Secret Diary API — Project Analysis

**Original analysis:** 2026-11-28
**Last updated:** 2026-12-09 (MVP: persistence, authentication, diary CRUD)
**Branch:** `feat/persistence-foundation`. The MVP work is **uncommitted** on this branch. `main` is at `d299a59` (M1–M5 tooling + S6 fix, pushed).
**CI:** the `quality` job now runs a PostgreSQL 17 service container, applies migrations, then runs the tests (see §7). A local simulation of the job passed. Hosted runs are still blocked by an account-level GitHub Actions restriction.
**Remote:** `github.com/NJ0107/secret-diary-backend`
**Runtime checked:** Node v22.19.0, TypeScript 6.0.3, Docker 29.10.1, PostgreSQL 17 (Compose)

> Method: read every source and config file, ran the project's tooling, and exercised the running stack. Findings marked **[verified]** were reproduced by running something.
>
> Update (2026-12-09): the MVP (PostgreSQL + Sequelize + Umzug, argon2id + JWT auth, diary CRUD with ownership checks) was implemented and verified locally, including in Docker Compose. All sections were updated.

---

## Executive Summary

The project is now a **working MVP backend**: users can register, log in, and create, list, read, update and delete their own diary entries. Data is in PostgreSQL behind reversible migrations, and every check below was run on 2026-12-09.

| Area                     | Status                        | Evidence                                                                              |
| ------------------------ | ----------------------------- | ------------------------------------------------------------------------------------- |
| Tooling (M1–M5)          | ✅ Done (2026-12-07)          | ESLint, Prettier, Vitest, Docker, Compose, CI workflow                                |
| Database (PostgreSQL 17) | ✅ Done, verified locally     | Sequelize 6 pool, 2 Umzug migrations, down/up/down tested, readiness checks DB        |
| Authentication           | ✅ Done, verified locally     | register / login / me, argon2id, HS256 JWT (15 min), 409 on duplicate email           |
| Diary CRUD               | ✅ Done, verified locally     | UUID ids, pagination, per-user scoping (404 for other users' entries)                 |
| Docker Compose           | ✅ Done, verified locally     | postgres → migrate → api, all healthy; graceful stop closes HTTP then DB pool, exit 0 |
| Tests                    | ✅ 74 tests, all passing      | 8 files; real PostgreSQL; cross-user, invalid-token and migration tests               |
| CI workflow              | ✅ Updated, simulated locally | PostgreSQL 17 service + migrate step; hosted runs still blocked at account level      |

Coverage: **97.28% statements, 84.9% branches, 100% functions, 97.28% lines** (thresholds 90/70/90/90 unchanged).

**Production readiness:** a credible MVP for demos, **not production-ready**. Main blockers: no rate limiting on auth, open CORS, no refresh tokens / revocation, diary content not encrypted at rest, and no hosted CI run yet.

---

## 1. Current Architecture

### Stack

| Concern             | Choice                                                                        |
| ------------------- | ----------------------------------------------------------------------------- |
| Runtime             | Node.js ≥ 22, ES modules (`"type": "module"`)                                 |
| Language            | TypeScript 6.0.3, `strict`, `noUncheckedIndexedAccess`, `NodeNext` resolution |
| HTTP framework      | Express 5.3 (handles async errors natively)                                   |
| Database            | PostgreSQL 17 (Compose), `pg` 8 driver                                        |
| ORM / migrations    | Sequelize 6.37 / Umzug 3.8 (explicit migration list, `sequelize_meta` table)  |
| Auth                | argon2 0.45 (argon2id), jsonwebtoken 9 (HS256)                                |
| Validation          | Zod 4 (env, request bodies, params, query)                                    |
| Logging             | pino 10 + pino-http 11, with redaction                                        |
| Security middleware | helmet 8, cors 2.8                                                            |
| Dev tooling         | tsx, ESLint 10 + typescript-eslint, Prettier 3, Vitest 5, Supertest 7         |

### Layout

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full description.

```
src/
├── server.ts             # DB check, listen, graceful shutdown (HTTP → DB pool)
├── app.ts                # middleware + routes (exported for tests)
├── config/               # env.ts (Zod), logger.ts (pino + redaction)
├── db/                   # sequelize.ts (pool), migrator.ts (Umzug), migrate.ts (CLI), migrations/
├── models/               # user.model.ts, diary.model.ts
├── auth/                 # password.ts (argon2id), token.ts (JWT)
├── errors/               # app-error.ts
├── schemas/              # Zod request schemas
├── services/             # auth.service.ts, diary.service.ts
├── middlewares/          # request-id, authenticate, not-found, error-handler
└── routes/               # health, auth, diary
tests/                    # 8 files, 74 tests; support/ has global setup + helpers
```

### Request pipeline (`src/app.ts`)

```
requestId → helmet → cors(*) → express.json(100kb) → pino-http
  → /health → /api/auth → /api/diaries [authenticate] → notFound → errorHandler
```

### Layering

routes (HTTP + Zod parsing) → services (business rules, ownership) → Sequelize models. The planned repository layer was not added: the models already are the data-access layer. The empty `controllers/`, `repositories/`, `types/` and `utils/` folders from the original plan are not used.

### Response envelope

These are used consistently in the code that exists:

```json
{ "success": true,  "data": { ... } }
{ "success": false, "error": { "code": "...", "message": "..." }, "requestId": "..." }
```

### Strengths

- `app` is separate from `server`, so Supertest can test it without opening a port.
- Env validation fails fast at startup.
- Graceful shutdown on SIGINT/SIGTERM (HTTP server, then DB pool), with a re-entrancy guard and a 10s forced-exit timer.
- Logger redacts auth headers, request bodies, passwords, tokens and `content` (including nested keys); SQL logging is off.
- `x-powered-by` is disabled, JSON body size is limited, and helmet is on.
- Strict TS settings, including `noUncheckedIndexedAccess`.
- Separate liveness and readiness endpoints, as Kubernetes expects.

---

## 2. Completed Foundation Work

These are application foundation items, labelled F0–F8 so they aren't confused with the tooling milestones M1–M5 in the Executive Summary.

| #   | Item                                       | Status                        | Notes                                                                  |
| --- | ------------------------------------------ | ----------------------------- | ---------------------------------------------------------------------- |
| F0  | Project init (npm, TS, `.gitignore`)       | ✅ Committed                  | `032eafc`                                                              |
| F1  | App/server split and graceful shutdown     | ✅ Committed/pushed `19a49e3` | `app.ts`, `server.ts`                                                  |
| F2  | Validated env config                       | ✅ Committed/pushed `19a49e3` | `config/env.ts`                                                        |
| F3  | Structured logging and request correlation | ✅ Committed/pushed `19a49e3` | `config/logger.ts`, `request-id.ts`, pino-http                         |
| F4  | Baseline security middleware               | ✅ Committed/pushed `19a49e3` | helmet, body limit, `x-powered-by` off (CORS still open)               |
| F5  | Health endpoints                           | ✅ Committed/pushed `19a49e3` | `/health/live` and `/health/ready` (readiness is a stub)               |
| F6  | 404 and error handler with JSON envelope   | ✅ Done                       | Malformed JSON → 400, oversized body → 413, others → 500 (S6 fixed)    |
| F7  | TypeScript build                           | ✅ Committed/pushed `4a12e8e` | `npm run typecheck` and `npm run build` pass **[verified 2026-12-07]** |
| F8  | Lint/format/test tooling                   | ✅ Committed/pushed `4a12e8e` | Working since tooling milestones M1–M2 (see §4, §5)                    |

---

## 3. MVP Milestones and Remaining Gaps

### 3.1 Done in the MVP (2026-12-09, uncommitted)

| Phase          | Delivered                                                                                                                                                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database       | Sequelize 6 + `pg`, pool (`DB_POOL_MAX`), Umzug migrations (`users`, `diaries`) with `down`, `db:migrate[:undo/:status]` scripts, DB-aware readiness (503), Compose `postgres` + `migrate` services, DB pool closed on shutdown                 |
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`; argon2id; HS256 JWT with pinned alg/iss/aud; `authenticate` middleware; Zod validation; 409 on duplicate email via unique index; env-validated `JWT_SECRET` (≥ 32 chars) |
| Diary          | `POST/GET /api/diaries`, `GET/PATCH/DELETE /api/diaries/:id`; UUIDs; `page`/`limit` pagination (max 100); every query scoped by `user_id`; other users' entries → 404                                                                           |
| Errors         | `AppError` + Zod mapping (400 `VALIDATION_ERROR` with paths, never input values)                                                                                                                                                                |

### 3.2 Still missing

- **Refresh tokens and logout** (access tokens can't be revoked before expiry).
- **Rate limiting** on `/api/auth/*` (S3).
- **Encryption at rest** for diary content (S4).
- Account deletion / data export; password change.
- Search, sorting options, cursor pagination.
- OpenAPI spec / Swagger UI.
- Naming is inconsistent: the package is `secret-diary-backend`, the folder and service name `secret-diary-api`.

---

## 4. Tests

### Current state **[verified 2026-12-09]**

- Vitest 5 + Supertest against a **real PostgreSQL** test database (`*_test`). `tests/support/global-setup.ts` refuses non-`_test` databases, creates the test databases if missing and applies migrations. Tests use unique emails instead of truncating tables, so files run in parallel.
- **8 test files, 74 tests, all passing.**
- Coverage (v8, `src/**/*.ts`, excluding the `server.ts` and `db/migrate.ts` entry points): **97.28% statements, 84.9% branches, 100% functions, 97.28% lines.** Thresholds unchanged (90/70/90/90).

| Area                  | Tests                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Health                | live 200; ready 200 with `database: "up"`; ready **503** when DB is down; live doesn't touch DB                                                          |
| Register              | 201 + token; argon2id hash stored; email normalised; **duplicate (case-insensitive) → 409**; validation 400s; password not echoed; no body → 400         |
| Login                 | valid → token; **wrong password → 401**; **unknown email → identical 401**; malformed → 400                                                              |
| `/me` and tokens      | valid → user; missing / garbage / non-Bearer / empty / **forged secret** / **`alg: none`** / **expired** / deleted user → 401                            |
| Diary CRUD            | create (trimmed title, UUID, no `userId` leak), validation 400s incl. injected `userId`, read, 404, malformed id 400, patch, empty patch 400, delete 204 |
| Pagination            | defaults, newest-first order, page 2 of 3, invalid `page`/`limit` → 400                                                                                  |
| **Cross-user access** | B can't list, read, update or delete A's diary (404) and A's data is unchanged                                                                           |
| Unauthorized          | all 5 diary routes without a token → 401                                                                                                                 |
| Migrations            | down to 0 → up → down 1 step → down to 0, in a separate throwaway DB; columns, FK `ON DELETE CASCADE`, unique email index                                |
| Existing (unchanged)  | request id, 404s, error handler (500/400/413), security headers                                                                                          |

### Tests still missing

- Env config (`env.ts` exits at import time; refactor into `parseEnv()`).
- Logger redaction unit test.
- Rate-limit tests (once rate limiting exists).

---

## 5. ESLint and Prettier Setup

**Resolved in tooling milestone M1.** On 2026-11-28 both tools were installed but their configs were in `src/`, so they didn't take effect (ESLint couldn't find a config; Prettier only applied to `src/`).

### ESLint **[verified passing 2026-12-07]**

- `eslint.config.js` is at the repo root. `npm run lint` (`eslint .`) exits 0.
- `tsconfig.json` no longer lists `src/eslint.config.js`.
- Optional: switch to type-aware linting (`tseslint.configs.recommendedTypeChecked` with `parserOptions.projectService: true`) to catch floating promises and unsafe `any`.
- Minor: `tseslint.config()` is deprecated in recent typescript-eslint in favour of ESLint's `defineConfig()`.

### Prettier **[verified passing 2026-12-07]**

- `.prettierrc.json` and `.prettierignore` are at the repo root. `npm run format:check` (`prettier --check .`) reports that all files use Prettier style.
- `.gitattributes` (`* text=auto eol=lf`) keeps line endings consistent with Prettier's `endOfLine: "lf"` on Windows.

### TypeScript version

- TypeScript is `^6.0.3` (6.0.3 installed). `typescript@latest` is 7.0.2, but **typescript-eslint 8.x (including the latest, 8.74.0) requires TypeScript `>=4.8.4 <6.1.0`**, so TypeScript 7 isn't supported by the lint toolchain yet. Stay on 6.0.x until typescript-eslint supports 7.

### Missing supporting tooling

- No `.editorconfig`.
- No pre-commit hooks (husky + lint-staged) to block unformatted or unlinted commits.
- No commit-message linting (commitlint). Optional, but commit history already uses Conventional Commits.
- `.vscode/` is gitignored, so there are no shared editor settings or recommended extensions. That's a choice, not a defect.

---

## 6. Docker Setup

**Done in tooling milestones M3 (Docker) and M4 (Compose); verified locally with Docker 29.10.1.**

### `Dockerfile` **[verified 2026-12-07]**

- Three stages on `node:22-alpine`: `build` (`npm ci` + `npm run build`), `prod-deps` (`npm ci --omit=dev`), `runtime`.
- The runtime image contains only `package.json`, `dist/` and production `node_modules`. No dev tools, tests or `.env` files.
- Runs as the non-root `node` user (`uid=1000`), `NODE_ENV=production`, `PORT=3000`, `EXPOSE 3000`.
- `HEALTHCHECK` calls `GET /health/live` with Node's built-in `fetch`.
- Exec-form `CMD ["node", "dist/server.js"]`, so SIGTERM reaches the graceful-shutdown handler. `docker stop` closed the server cleanly with exit code 0.
- Image size: 258 MB on disk, 63.5 MB content.
- `.dockerignore` excludes `node_modules`, `dist`, `coverage`, `.git`, `.env*` (except `.env.example`), `tests`, dev configs, docs and `.github`.

### `compose.yaml` **[verified 2026-12-09]**

- Project `secret-diary`, services `postgres` (17-alpine, named volume `postgres-data`, `pg_isready` healthcheck, port bound to `127.0.0.1:${POSTGRES_PORT:-5432}`), `migrate` (same image, `node dist/db/migrate.js up`, exits) and `api`.
- `api` waits for `postgres: service_healthy` **and** `migrate: service_completed_successfully`.
- `POSTGRES_PASSWORD` and `JWT_SECRET` are required (`${VAR:?}`); Compose refuses to start without them. Each container receives only the variables listed under its `environment:`.
- Verified: `docker compose up -d --build --wait` → all healthy; migrate exit 0; live smoke test of register / login / me / CRUD / cross-user denial; stopping Postgres → `/health/ready` 503 while `/health/live` stays 200, back to 200 after restart; `docker compose stop api` → "HTTP server closed", "Database pool closed", exit 0.
- argon2's prebuilt musl binary works in the Alpine image without install scripts.
- Image size: 303 MB on disk (was 258 MB; adds sequelize, pg, argon2).

### Still to do

- Run migrations from CD as a separate step in a real deployment (the Compose `migrate` job is the local equivalent).
- Postgres backups.

---

## 7. CI/CD Setup

**CI added in tooling milestone M5. Every step passes locally, but hosted runs on GitHub are blocked by an account-level GitHub Actions restriction.** There is no CD (deployment or publishing).

### `.github/workflows/ci.yml`

- Triggers: push to `main`, pull requests targeting `main`, and manual `workflow_dispatch`.
- Permissions: `contents: read` only. Checkout uses `persist-credentials: false`. No secrets are used.
- **`quality` job** (`ubuntu-latest`, Node 22, npm cache keyed on `package-lock.json`): `npm ci` → `format:check` → `lint` → `typecheck` → wait for PostgreSQL → `db:migrate` + `db:migrate:status` → `test:coverage` (fails below the coverage thresholds) → `build`.
- **PostgreSQL service** (added 2026-12-09): `postgres:17-alpine` with CI-only placeholder credentials (`ci` / `ci-only-password`, not secrets) and database `secret_diary_test`. The runner waits for its `pg_isready` health check before starting the steps, and a "Wait for PostgreSQL" step re-checks with `pg_isready` inside the container (up to 60 s). Job-level `TEST_DATABASE_URL` points the tests at it. The migrate step uses the production migration CLI; the test global setup then finds nothing pending and creates `secret_diary_migrations_test` for the round-trip test.
- **Verified by local simulation (2026-12-09):** same steps, in order, against a fresh `postgres:17-alpine` container with the same credentials. All exit 0: 2 migrations applied, 74 tests, coverage 97.28 / 84.9 / 100 / 97.28.
- **`docker` job** (`needs: quality`): builds the Dockerfile as `secret-diary-api:ci`. The image is not pushed.

### Still to do

- Confirm the first hosted run on GitHub once the account-level Actions restriction is lifted.
- Add `npm audit --omit=dev` or the dependency-review action on PRs.
- CodeQL, Dependabot/Renovate, branch protection, image publishing and a deploy workflow.

---

## 8. Security Concerns

Ordered by severity. Items marked **[verified]** were reproduced against the running server.

### High: fix before any real use

| #   | Issue                                                | Location              | Detail                                                                                                                                                                                                      |
| --- | ---------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | ✅ **Fixed:** ~~No authentication or authorization~~ | auth + diary services | JWT auth on all diary routes; every diary query scoped by `user_id`; cross-user tests pass **[verified]**. Remaining: no refresh tokens or revocation (see S11).                                            |
| S2  | **CORS allows any origin** **[verified]**            | `app.ts` `cors()`     | Responds `Access-Control-Allow-Origin: *` to `Origin: https://evil.example`. Use an allow-list from env (`CORS_ORIGINS`). If you use cookie auth, set `credentials: true` with explicit origins.            |
| S3  | **No rate limiting**                                 | n/a                   | Login and registration will be open to brute force and credential stuffing. Add `express-rate-limit`, stricter on `/auth/*`. Use a Redis store when running multiple instances.                             |
| S4  | **No encryption plan for diary content**             | n/a                   | The product's main promise is secrecy. Plan for application-level encryption (AES-256-GCM with a per-user data key wrapped by a KMS or master key) or at least column-level encryption, plus TLS to the DB. |

### Medium

| #   | Issue                                                                      | Location                        | Detail                                                                                                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S5  | **Client-controlled `x-request-id` is trusted unvalidated** **[verified]** | `request-id.ts`                 | A 3,000-character header was accepted, echoed in the response, and written into every log line. This allows log forging/pollution and header amplification. Validate it (e.g. `^[A-Za-z0-9-]{1,128}$` or UUID-only) and otherwise generate a new one.                                                                  |
| S6  | ✅ **Fixed:** ~~All errors return 500~~                                    | `error-handler.ts`              | Malformed JSON now returns **400** `INVALID_JSON` and a body over 100 KB returns **413** `PAYLOAD_TOO_LARGE`, each with a fixed safe message and the request ID; both are logged at `warn` level without the raw request bodies. `AppError` and Zod errors are now mapped too (2026-12-09); anything else returns 500. |
| S7  | **Error logs lose message and stack** **[verified]**                       | `error-handler.ts`, `server.ts` | Errors are logged under the key `error`, but pino only applies its error serializer to `err`. In the logs, the JSON parse error had **no `message` and no `stack`**. Log as `{ err: error }`, or set `serializers: { error: pino.stdSerializers.err }`.                                                                |
| S8  | ✅ **Fixed:** ~~Redaction only covers top-level keys~~                     | `logger.ts`                     | `"password"` matches only a root-level `password`. A nested `req.body.password` or `user.passwordHash` would be logged in clear text. Use wildcard paths such as `*.password`, `*.passwordHash` and `res.headers["set-cookie"]`.                                                                                       |
| S9  | **`trust proxy` not configured**                                           | `app.ts`                        | Behind a load balancer, `req.ip` will be the proxy's IP. That breaks IP-based rate limiting and makes logs inaccurate. Set `app.set("trust proxy", <hops>)` from env.                                                                                                                                                  |
| S10 | **No `unhandledRejection` or `uncaughtException` handlers**                | `server.ts`                     | The process crashes without a structured log entry. Log with pino, then shut down cleanly.                                                                                                                                                                                                                             |
| S11 | **Access tokens can't be revoked**                                         | `auth/token.ts`                 | Stateless 15-minute JWTs; no refresh token, logout or revocation after a password change. Add hashed, rotating refresh tokens or a per-user token version.                                                                                                                                                             |
| S12 | **Registration reveals whether an email exists**                           | `auth.service.ts`               | `409 EMAIL_ALREADY_REGISTERED` is a deliberate UX trade-off. Rate limiting (S3) reduces the enumeration risk; a stricter design sends a verification email instead.                                                                                                                                                    |
| S13 | **Tokens returned in the JSON body**                                       | auth routes                     | Clients must store them; storing in `localStorage` exposes them to XSS. Consider `HttpOnly; Secure; SameSite` cookies for browser clients (with CSRF protection).                                                                                                                                                      |

### Low / informational

- `notFound` echoes the raw `originalUrl` in the message. JSON-encoded, so there's no XSS risk, but it can echo very long URLs. Consider truncating.
- Helmet's default CSP is designed for HTML. That's harmless for a JSON API; a stricter `default-src 'none'` is possible.
- ~~`shutdown()` can be triggered twice~~ **Fixed:** a guard flag ignores repeated signals.
- S7 is partly addressed: unhandled errors are now logged with `name` and `stack` (database errors with name only, since their message and SQL can contain user data).
- `uuid` < 11.1.1 (moderate, GHSA-w5hq-g745-h8pq) came in via `sequelize`. Sequelize only uses `v1`/`v4` without a buffer, so it wasn't exploitable here, but `package.json` `overrides` pins `sequelize → uuid ^11.1.1`; `npm audit --omit=dev` reports 0 vulnerabilities. Re-check this override when upgrading Sequelize.
- `env.ts` calls `process.exit(1)` at import time, which makes it hard to test (see §4). (Now uses `z.flattenError`.)
- CI doesn't run `npm audit` yet. Add it (see §7). On 2026-12-07, `npm audit fix` updated two transitive dev dependencies of ESLint (`cross-spawn` 7.0.6 → 7.1.2, critical, Windows-only command injection; `minimatch` 11.0.9 → 11.0.10, low). `npm audit` then reported 0 vulnerabilities, and production dependencies had none to begin with.
- The dependency set is small and current (Express 5, helmet 8, pino 10), which keeps the attack surface small.

### Security checklist status

- ✅ argon2id password hashing; generic "invalid credentials"; dummy-hash verify for unknown emails.
- ✅ Short-lived access JWTs (15 min), pinned `HS256`, issuer and audience checked.
- ⬜ Rotating, revocable refresh tokens; `HttpOnly` cookie option.
- ✅ ORM only, no string-built SQL. ✅ SQL logging disabled.
- ✅ IDOR protection: every diary query scoped by `user_id`, 404 for other users' entries.
- ✅ UUID ids.
- ⬜ Rate limiting, CORS allow-list, encryption at rest, account deletion and data export.

---

## 9. Production Readiness Assessment

| Dimension               | Score (0–5) | Notes                                                                                     |
| ----------------------- | ----------- | ----------------------------------------------------------------------------------------- |
| Functionality           | 3.5         | Auth + diary CRUD + pagination work end to end; no refresh tokens, search or account mgmt |
| Code structure          | 4           | routes → services → models; small, explicit, testable                                     |
| Configuration           | 4           | Zod-validated env including DB and JWT secret; `.env.example` documented                  |
| Observability           | 3           | pino, request ids, DB-aware readiness; no metrics or tracing                              |
| Error handling          | 4           | `AppError`, Zod 400s, body errors, safe 500s                                              |
| Security                | 3           | argon2id, hardened JWT, ownership checks, redaction; no rate limit, open CORS, no revoke  |
| Testing                 | 4           | 74 integration tests on real Postgres incl. cross-user and migrations; 97% coverage       |
| Code quality tooling    | 4           | ESLint, Prettier, typecheck pass; no pre-commit hooks                                     |
| Containerization        | 4           | Compose with Postgres, migration job, health-gated startup, graceful stop verified        |
| CI/CD                   | 2.5         | Workflow with Postgres service passes in local simulation; hosted runs blocked; no CD     |
| Documentation           | 4           | README, ARCHITECTURE, LEARNING_GUIDE, this analysis                                       |
| Version control hygiene | 3           | Feature branch; MVP not yet committed                                                     |

**Overall: a solid, demonstrable MVP; not production-ready.**

**Production blockers:** rate limiting on auth, CORS allow-list, refresh tokens / revocation, encryption at rest for diary content, a green hosted CI run, TLS and backups for the production database.

---

## 10. Prioritized Roadmap

### Phase 0: Fix the foundation (mostly done in tooling milestones M1–M4)

1. ✅ Move `eslint.config.js`, `vitest.config.ts`, `.prettierrc.json` and `.prettierignore` from `src/` to the repo root. Remove `src/eslint.config.js` from `tsconfig.include`.
2. ✅ Delete `src/server.js`, `server.d.ts` and both `.map` files, and stop committing build output.
3. ✅ Add the `test`, `test:watch` and `test:coverage` scripts. Install `@vitest/coverage-v8`.
4. ✅ Add `tsconfig.build.json`, so `dist/` only contains app code and tests still get type-checked.
5. ✅ `npm run format:check` and `npm run lint` pass cleanly.
6. ✅ Add `.env.example`. ⬜ `.editorconfig` is still missing.
7. ✅ **Commit** the current work in logical commits (`7227d0d`..`018d45e`).

### Phase 1: Harden the existing code and add tests (1–2 days)

1. Error handling: add an `AppError` hierarchy in `src/errors/`, respect `err.status` with `expose`, map Zod errors to 400, and only log 5xx at `error` level. _(The 400/413 part of S6 is already fixed.)_
2. Log errors under `err` and use wildcard redaction paths. _(Fixes S7 and S8.)_
3. Validate or replace `x-request-id`. _(Fixes S5.)_
4. Add a CORS allow-list from env and configure `trust proxy`. _(Fixes S2 and S9.)_
5. Add process-level error handlers and a re-entrancy guard on shutdown. _(Fixes S10.)_
6. Refactor `env.ts` into a pure `parseEnv()` for testability.
7. Write the remaining tests listed in §4 (env config, logger redaction, oversized `x-request-id`).
8. Add husky and lint-staged pre-commit hooks.

### Phase 2: CI and containers (mostly done in tooling milestones M3–M5)

1. ✅ GitHub Actions `ci.yml`: format check, lint, typecheck, test with coverage, build, Docker build. ⬜ Verify on GitHub (blocked by an account-level Actions restriction). ⬜ Add an audit step.
2. ✅ Multi-stage `Dockerfile`, `.dockerignore` and `compose.yaml`. ⬜ Add Postgres to Compose (Phase 3).
3. ⬜ Dependabot and CodeQL; branch protection on `main` requiring the `quality` and `docker` checks.

### Phase 3: Persistence ✅ (2026-12-09)

1. ✅ Sequelize 6 + `pg`; `DATABASE_URL`, `DB_POOL_MAX`, `DB_SSL` in the env schema.
2. ✅ Umzug migrations: `users`, `diaries` (UUID PKs, FK with cascade, `(user_id, created_at)` index).
3. ✅ `/health/ready` checks the DB (503 on failure); the pool is closed on shutdown.
4. ✅ Integration tests against real Postgres (Compose test DB). ✅ CI Postgres service.

### Phase 4: Authentication (mostly ✅ 2026-12-09)

1. ✅ Register, login, `GET /me`. ⬜ Refresh, logout.
2. ✅ argon2id, JWT access tokens. ⬜ Rotating hashed refresh tokens in HttpOnly cookies.
3. ✅ `authenticate` middleware. ⬜ Rate limiting on `/api/auth/*` (S3).
4. ✅ Zod request schemas (parsed in handlers; errors mapped centrally).
5. ✅ Auth test suite.

### Phase 5: Diary features (mostly ✅ 2026-12-09)

1. ✅ CRUD with ownership scoping on every query, with IDOR tests.
2. ✅ Offset pagination, newest first. ⬜ Cursor pagination, sorting options, tags, search.
3. ⬜ Encryption at rest for title and content (S4).
4. ⬜ OpenAPI spec and Swagger UI. ✅ README, ARCHITECTURE, LEARNING_GUIDE.

### Next steps, in order

1. ✅ Postgres service in CI. ⬜ Get a green hosted run (blocked at account level).
2. Rate limiting on auth + CORS allow-list + `trust proxy` (S2, S3, S9).
3. Refresh tokens + logout (S11).
4. Encryption at rest for diary content (S4).
5. OpenAPI docs.

### Phase 6: Production operations (ongoing)

1. Choose a deploy target; add a CD workflow with environment secrets; run migrations as a deploy step.
2. Metrics (`prom-client` `/metrics`) and/or OpenTelemetry tracing; log shipping.
3. Backups and restore drills for Postgres; secret rotation.
4. Account deletion and data export (privacy compliance).
5. Load test the main endpoints; set SLOs.

---

### Appendix 0: Verification on 2026-12-09 (MVP)

| Command / check                                     | Result                                                                                                                     |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check`                              | ✅ All matched files use Prettier code style                                                                               |
| `npm run lint`                                      | ✅ exit 0                                                                                                                  |
| `npm run typecheck`                                 | ✅ exit 0                                                                                                                  |
| `npm test`                                          | ✅ 8 files, 74 tests, all passing (real PostgreSQL 17)                                                                     |
| `npm run test:coverage`                             | ✅ thresholds met; 97.28 / 84.9 / 100 / 97.28 (stmts / branches / funcs / lines)                                           |
| `npm run build`                                     | ✅ exit 0; `dist/db/migrations/*.js` present                                                                               |
| `npm audit --omit=dev`                              | ✅ 0 vulnerabilities (with the `uuid` override)                                                                            |
| `npm run db:migrate:status`                         | ✅ 2 executed, 0 pending                                                                                                   |
| Migration reversibility                             | ✅ automated test: down to 0 → up → down 1 → down to 0                                                                     |
| `docker compose up -d --build --wait`               | ✅ postgres healthy, migrate exit 0, api healthy                                                                           |
| Live smoke test (register/login/me/CRUD)            | ✅ 201/409/200/401/201/200/200/200/204/404 as expected                                                                     |
| Live cross-user test                                | ✅ B gets 404 on GET/PATCH/DELETE of A's diary; B's list total 0                                                           |
| Logs scanned for passwords, tokens, hashes, content | ✅ 0 matches; `authorization` header shown as `[REDACTED]`                                                                 |
| Postgres stopped                                    | ✅ `/health/ready` 503, `/health/live` 200; ready back to 200 after restart                                                |
| `docker compose stop api`                           | ✅ "HTTP server closed" → "Database pool closed", exit 0                                                                   |
| GitHub Actions run                                  | ⬜ Not run on GitHub (account-level block); the `quality` steps passed in a local simulation against a fresh PostgreSQL 17 |

### Appendix A: Verification on 2026-12-07 (after M1–M5)

| Command                                 | Result                                                                                                   |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm ci`                                | ✅ exit 0                                                                                                |
| `npm run format:check`                  | ✅ All matched files use Prettier code style                                                             |
| `npm run lint`                          | ✅ exit 0                                                                                                |
| `npm run typecheck`                     | ✅ exit 0                                                                                                |
| `npm run test:coverage`                 | ✅ 20 tests, all passing; thresholds met; 95.23 / 86.66 / 100 / 95.23 (stmts / branches / funcs / lines) |
| `npm run build`                         | ✅ exit 0; `dist/` contains only compiled `src/`                                                         |
| `docker build -t secret-diary-api:ci .` | ✅ 258 MB on disk, 63.5 MB content                                                                       |
| `docker compose up --wait`              | ✅ healthy; `/health/live` 200, `/health/ready` 200, unknown route 404; runs as `node`                   |
| `docker compose stop`                   | ✅ SIGTERM → "HTTP server closed", exit 0                                                                |
| `npm audit --omit=dev` / `npm audit`    | ✅ 0 vulnerabilities (after `npm audit fix`)                                                             |
| GitHub Actions run                      | ⬜ Blocked by an account-level GitHub Actions restriction                                                |

### Appendix B: Original commands and results (2026-11-28, before M1)

| Command                                        | Result                                                                                  |
| ---------------------------------------------- | --------------------------------------------------------------------------------------- |
| `npx tsc --noEmit`                             | ✅ exit 0                                                                               |
| `npx eslint .`                                 | ❌ "ESLint couldn't find an eslint.config.* file"                                       |
| `npx prettier --check .`                       | ❌ `src/vitest.config.ts` not formatted                                                 |
| `npx prettier --find-config-path package.json` | ❌ no config found (config only applies under `src/`)                                   |
| `npx vitest run`                               | ❌ "No test files found"; used the default include pattern, so the config wasn't loaded |
| `npm test`                                     | ❌ Missing script                                                                       |
| `GET /health/live`, `/health/ready`            | ✅ 200, correct envelope, helmet headers, `x-request-id`                                |
| `GET /nope`                                    | ✅ 404 `ROUTE_NOT_FOUND`                                                                |
| `POST` malformed JSON                          | ❌ 500 (expected 400)                                                                   |
| `POST` 200 KB body                             | ❌ 500 (expected 413)                                                                   |
| 3,000-char `x-request-id`                      | ⚠ Accepted and echoed                                                                   |
| `Origin: https://evil.example`                 | ⚠ `Access-Control-Allow-Origin: *`                                                      |
