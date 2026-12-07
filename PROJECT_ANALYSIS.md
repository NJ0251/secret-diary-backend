# Secret Diary API — Project Analysis

**Original analysis:** 2026-11-28
**Last updated:** 2026-12-07 (after tooling milestones M1–M5 and the S6 fix)
**Branch:** `main`. M1–M5 are committed and pushed (`7227d0d`..`018d45e`). The S6 fix (malformed JSON → 400, oversized body → 413) is merged into `main` (`211508d`).
**CI:** GitHub Actions is implemented and verified locally; hosted runs remain blocked by an account-level GitHub Actions restriction.
**Remote:** `github.com/NJ0107/secret-diary-backend`
**Runtime checked:** Node v22.19.0, npm 11.19.1, TypeScript 6.0.3, Docker 29.10.1

> Method (2026-11-28): read every source and config file, ran the project's own tooling, and started the server on a temporary port to probe the endpoints. Findings marked **[verified]** were reproduced by running something.
>
> Update (2026-12-07): the tooling sections (§4–§7, §9, §10, appendix) were updated after the tooling milestones M1–M5. The application code in `src/` has **not** changed since the original analysis, so the architecture (§1), missing features (§3) and security findings (§8) still apply.

---

## Executive Summary

The project is an **early foundation**. It has a clean Express 5 + TypeScript (ESM, strict) skeleton with validated config, structured logging, request IDs, security headers, health checks and graceful shutdown. **None of the diary features exist yet**: no database, no authentication, no diary entries, no validation schemas.

The **tooling foundation is now in place** (tooling milestones M1–M5, all complete and verified locally on 2026-12-07):

| #   | Tooling milestone | Status                    | Result                                                                                                          |
| --- | ----------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| M1  | ESLint + Prettier | ✅ Done, verified locally | Configs at the repo root; `npm run lint` and `npm run format:check` pass                                        |
| M2  | Automated testing | ✅ Done, verified locally | Vitest + Supertest: 20 tests, all passing (including fixed S6 400/413 checks); `npm run typecheck` covers tests |
| M3  | Docker            | ✅ Done, verified locally | Multi-stage image builds, runs as non-root, becomes healthy, shuts down cleanly on SIGTERM                      |
| M4  | Docker Compose    | ✅ Done, verified locally | `docker compose up --wait` reaches healthy; health and 404 endpoints respond                                    |
| M5  | GitHub Actions CI | ✅ Done, verified locally | `.github/workflows/ci.yml` passes locally. **Hosted runs blocked by an account-level Actions restriction.**     |

Coverage: **95.23% statements, 86.66% branches, 100% functions, 95.23% lines.**

All of this work is committed (`7227d0d`..`018d45e`) and pushed to `origin/main`. The two error-handling bugs (malformed JSON and oversized bodies returned 500 instead of 400/413, see S6) are fixed.

**Production readiness:** not production-ready. The tooling is in place, but there are no diary features, no auth and no persistence yet.

---

## 1. Current Architecture

### Stack

| Concern                   | Choice                                                                        |
| ------------------------- | ----------------------------------------------------------------------------- |
| Runtime                   | Node.js ≥ 22, ES modules (`"type": "module"`)                                 |
| Language                  | TypeScript 6.0.3, `strict`, `noUncheckedIndexedAccess`, `NodeNext` resolution |
| HTTP framework            | Express 5.3 (handles async errors natively)                                   |
| Validation                | Zod 4 (only used for env vars so far)                                         |
| Logging                   | pino 10 + pino-http 11                                                        |
| Security middleware       | helmet 8, cors 2.8                                                            |
| Config                    | dotenv + Zod schema                                                           |
| Dev tooling               | tsx (watch), ESLint 10 + typescript-eslint, Prettier 3, Vitest 5, Supertest 7 |
| Planned DB (per keywords) | PostgreSQL (no driver or ORM installed yet)                                   |

### Layout

Current layout (2026-12-07):

```
.
├── .github/workflows/ci.yml  # CI: quality job + docker build job
├── .gitignore  .gitattributes  .dockerignore  .prettierignore  .prettierrc.json
├── .env.example              # NODE_ENV, PORT, LOG_LEVEL
├── Dockerfile                # 3-stage node:22-alpine build, non-root runtime
├── compose.yaml              # local container run (api service only)
├── eslint.config.js
├── vitest.config.ts          # v8 coverage + thresholds
├── tsconfig.json             # noEmit; type-checks src, tests and vitest.config.ts
├── tsconfig.build.json       # emits src/ only into dist/
├── README.md                 # 3 lines
├── package.json / package-lock.json
├── tests/                    # 5 Supertest test files, 20 tests
└── src/
    ├── server.ts             # entry point: listen + graceful shutdown
    ├── app.ts                # Express app composition (exported, testable)
    ├── config/
    │   ├── env.ts            # Zod-validated env (NODE_ENV, PORT, LOG_LEVEL)
    │   └── logger.ts         # pino with redaction
    ├── middlewares/
    │   ├── request-id.ts     # x-request-id propagate/generate
    │   ├── not-found.ts      # 404 JSON envelope
    │   └── error-handler.ts  # 500 JSON envelope
    ├── routes/
    │   └── health.routes.ts  # GET /health/live, GET /health/ready
    └── controllers/  errors/  repositories/  schemas/
        services/  types/  utils/          # all empty (git doesn't track empty folders)
```

The stale compiled `src/server.js`, `server.d.ts` and `.map` files have been deleted, and the tool configs have moved from `src/` to the repo root.

### Request pipeline (`src/app.ts`)

```
requestId → helmet → cors(*) → express.json(100kb) → pino-http → /health router → notFound → errorHandler
```

### Intended layering

The empty folders show a layered design: **routes → controllers → services → repositories**, with `schemas/` (Zod), `errors/` (typed errors) and `types/`. That's a solid conventional design. Only the route layer has code so far.

### Response envelope

These are used consistently in the code that exists:

```json
{ "success": true,  "data": { ... } }
{ "success": false, "error": { "code": "...", "message": "..." }, "requestId": "..." }
```

### Strengths

- `app` is separate from `server`, so Supertest can test it without opening a port.
- Env validation fails fast at startup.
- Graceful shutdown on SIGINT/SIGTERM, with a 10s forced-exit timer that uses `unref()`.
- Logger redacts `authorization` and `cookie` headers.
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

## 3. Incomplete Milestones

Listed in rough dependency order.

### 3.1 Repository hygiene

- ~~Most of the code is uncommitted.~~ **Resolved:** `app.ts`, `config/`, `middlewares/`, `routes/`, `tests/`, and all the tool, Docker and CI configs are committed (`19a49e3`..`018d45e`) and pushed to `origin/main`.
- ~~Build output is committed in `src/`.~~ **Resolved (M1):** the stale `src/server.js`, `server.d.ts` and `.map` files were deleted in `7227d0d`. Builds now go to `dist/` via `tsconfig.build.json`.
- **Empty folders aren't tracked.** Git doesn't store empty directories, so the planned layer folders won't exist in a fresh clone.
- **The README has 3 lines.** There are no setup steps, env var docs, API docs or scripts reference.
- ~~There is no `.env.example`.~~ **Resolved (M4):** `.env.example` lists `NODE_ENV`, `PORT` and `LOG_LEVEL`.
- **Naming is inconsistent.** The package and repo are `secret-diary-backend`, the folder is `secret-diary-api`, and the health payload uses `service: "secret-diary-api"`.

### 3.2 Error model (`src/errors/`, empty)

- No `AppError`/`HttpError` class hierarchy (`NotFoundError`, `ValidationError`, `UnauthorizedError`, `ConflictError`, etc.).
- The error handler maps only the two body-parser errors (malformed JSON → 400 `INVALID_JSON`, oversized body → 413 `PAYLOAD_TOO_LARGE`). Zod errors and app errors are not mapped to their status codes yet.

### 3.3 Persistence layer (`src/repositories/`, empty)

- No PostgreSQL client (`pg`, Drizzle, Prisma or Kysely).
- No `DATABASE_URL` in the env schema.
- No migrations, seeds, or connection pool lifecycle (graceful shutdown should also close the pool).
- The readiness check doesn't check the database.

### 3.4 Authentication and users

- No user model, no registration or login.
- No password hashing (argon2id or bcrypt).
- No JWT or session handling. The logger already redacts `accessToken`/`refreshToken`, which suggests JWT with refresh tokens is planned.
- No auth middleware and no rate limiting on auth endpoints.

### 3.5 Diary domain (the core feature)

- No CRUD for diary entries (`POST/GET/PATCH/DELETE /entries`).
- No per-user ownership checks (each user must only see their own entries).
- No pagination, sorting or search.
- No encryption at rest for entry content. A "secret diary" should encrypt entries at the application or column level.

### 3.6 Request validation (`src/schemas/`, empty)

- No Zod schemas for request bodies, params or queries.
- No `validate(schema)` middleware.

### 3.7 API documentation

- No OpenAPI spec or Swagger UI.

---

## 4. Missing Tests

### Current state **[verified 2026-12-07]**

- Vitest 5 + Supertest, configured in the root `vitest.config.ts` (`tests/**/*.test.ts`, `LOG_LEVEL=fatal` during tests).
- Scripts: `test`, `test:watch`, `test:coverage`.
- **5 test files, 20 tests, all passing**, including the malformed JSON (400) and oversized body (413) cases (S6).
- `tsconfig.json` is no-emit and includes `tests/`, so `npm run typecheck` type-checks the tests. `tsconfig.build.json` emits only `src/` into `dist/`.
- Coverage (v8, `src/**/*.ts`, excluding the `server.ts` entry point): **95.23% statements, 86.66% branches, 100% functions, 95.23% lines.** The only uncovered code is the invalid-env exit path in `src/config/env.ts` (lines 15–17) and the non-string `type` branch in `src/middlewares/error-handler.ts` (line 28).
- Coverage thresholds are enforced in `vitest.config.ts`: statements 90, lines 90, functions 90, branches 70. Branches: 13 of 15 covered.

### Test status by area

| Area                | Status                                                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health/live`  | ✅ 200, payload, ISO-8601 timestamp                                                                                                                     |
| `GET /health/ready` | ✅ 200 now; a 503 test is needed once the DB exists                                                                                                     |
| Not found           | ✅ 404 `ROUTE_NOT_FOUND` envelope, method and query string in the message, unknown path under a known router                                            |
| Request ID          | ✅ Generates a UUID v4, unique per request, echoes and trims a supplied ID, replaces a blank one. ❌ No test yet for oversized or invalid IDs (S5)      |
| Error handler       | ✅ 500 envelope for sync and async errors without leaking message or stack. ✅ **Malformed JSON → 400** and **oversized body → 413** are now fixed (S6) |
| Security headers    | ✅ helmet headers present (including on error responses); `x-powered-by` absent                                                                         |
| Env config          | ❌ Not tested. Refactor `env.ts` into a pure `parseEnv()` so it can be tested without `process.exit`                                                    |
| Logger              | ❌ Not tested (redaction of `authorization` and `cookie`)                                                                                               |

### Tests needed later

- Unit tests for services, with mocked repositories.
- Integration tests for repositories against real Postgres (Testcontainers or a docker-compose test DB).
- Auth flows: register, login, refresh, logout, expired and invalid tokens.
- Authorization: user A can't read, update or delete user B's entries (IDOR tests).
- Validation edge cases and rate-limit behaviour.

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

### `compose.yaml` **[verified 2026-12-07]**

- Project `secret-diary`, one `api` service, image `secret-diary-api:local`, port `3000:3000`.
- Explicit `environment:` (no `env_file`): `NODE_ENV=production` and `PORT=3000` are pinned; only `LOG_LEVEL` is read from `.env` (default `info`). Only these three app variables reach the container.
- Healthcheck and non-root user are inherited from the image. `stop_grace_period: 15s` is longer than the app's 10s forced-shutdown timer.
- `docker compose up --wait` reaches healthy; `/health/live` and `/health/ready` return 200 and an unknown route returns the 404 envelope.

### Still to do

- Add `postgres` (named volume, healthcheck, `depends_on: condition: service_healthy`) once the persistence layer exists.
- Optional compose test setup with an ephemeral DB for integration tests.

---

## 7. CI/CD Setup

**CI added in tooling milestone M5. Every step passes locally, but hosted runs on GitHub are blocked by an account-level GitHub Actions restriction.** There is no CD (deployment or publishing).

### `.github/workflows/ci.yml`

- Triggers: push to `main`, pull requests targeting `main`, and manual `workflow_dispatch`.
- Permissions: `contents: read` only. Checkout uses `persist-credentials: false`. No secrets are used.
- **`quality` job** (`ubuntu-latest`, Node 22, npm cache keyed on `package-lock.json`): `npm ci` → `format:check` → `lint` → `typecheck` → `test:coverage` (fails below the coverage thresholds) → `build`.
- **`docker` job** (`needs: quality`): builds the Dockerfile as `secret-diary-api:ci`. The image is not pushed.

### Still to do

- Confirm the first hosted run on GitHub once the account-level Actions restriction is lifted (triggers, npm cache, Linux runner, job ordering).
- Add `npm audit --audit-level=high` or the GitHub dependency-review action on PRs.
- Add a Postgres service container once the DB exists.
- Push the image to GHCR on tag or main, once publishing is wanted.
- CodeQL workflow for static security analysis.
- Dependabot or Renovate for dependency updates.
- Branch protection on `main`: require CI to pass and require PR review.
- A deploy workflow (Render, Fly.io, Railway, ECS or similar) once a target is chosen, with secrets stored in GitHub Environments.

---

## 8. Security Concerns

Ordered by severity. Items marked **[verified]** were reproduced against the running server.

### High: fix before any real use

| #   | Issue                                     | Location          | Detail                                                                                                                                                                                                      |
| --- | ----------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | **No authentication or authorization**    | n/a               | Expected at this stage, but the API must not be deployed with diary endpoints until auth and ownership checks exist.                                                                                        |
| S2  | **CORS allows any origin** **[verified]** | `app.ts` `cors()` | Responds `Access-Control-Allow-Origin: *` to `Origin: https://evil.example`. Use an allow-list from env (`CORS_ORIGINS`). If you use cookie auth, set `credentials: true` with explicit origins.            |
| S3  | **No rate limiting**                      | n/a               | Login and registration will be open to brute force and credential stuffing. Add `express-rate-limit`, stricter on `/auth/*`. Use a Redis store when running multiple instances.                             |
| S4  | **No encryption plan for diary content**  | n/a               | The product's main promise is secrecy. Plan for application-level encryption (AES-256-GCM with a per-user data key wrapped by a KMS or master key) or at least column-level encryption, plus TLS to the DB. |

### Medium

| #   | Issue                                                                      | Location                        | Detail                                                                                                                                                                                                                                                                                                                           |
| --- | -------------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S5  | **Client-controlled `x-request-id` is trusted unvalidated** **[verified]** | `request-id.ts`                 | A 3,000-character header was accepted, echoed in the response, and written into every log line. This allows log forging/pollution and header amplification. Validate it (e.g. `^[A-Za-z0-9-]{1,128}$` or UUID-only) and otherwise generate a new one.                                                                            |
| S6  | ✅ **Fixed:** ~~All errors return 500~~                                    | `error-handler.ts`              | Malformed JSON now returns **400** `INVALID_JSON` and a body over 100 KB returns **413** `PAYLOAD_TOO_LARGE`, each with a fixed safe message and the request ID; both are logged at `warn` level without the raw request bodies. Other errors still return HTTP 500. Still to do: map `AppError` and Zod errors once they exist. |
| S7  | **Error logs lose message and stack** **[verified]**                       | `error-handler.ts`, `server.ts` | Errors are logged under the key `error`, but pino only applies its error serializer to `err`. In the logs, the JSON parse error had **no `message` and no `stack`**. Log as `{ err: error }`, or set `serializers: { error: pino.stdSerializers.err }`.                                                                          |
| S8  | **Redaction only covers top-level keys**                                   | `logger.ts`                     | `"password"` matches only a root-level `password`. A nested `req.body.password` or `user.passwordHash` would be logged in clear text. Use wildcard paths such as `*.password`, `*.passwordHash` and `res.headers["set-cookie"]`.                                                                                                 |
| S9  | **`trust proxy` not configured**                                           | `app.ts`                        | Behind a load balancer, `req.ip` will be the proxy's IP. That breaks IP-based rate limiting and makes logs inaccurate. Set `app.set("trust proxy", <hops>)` from env.                                                                                                                                                            |
| S10 | **No `unhandledRejection` or `uncaughtException` handlers**                | `server.ts`                     | The process crashes without a structured log entry. Log with pino, then shut down cleanly.                                                                                                                                                                                                                                       |

### Low / informational

- `notFound` echoes the raw `originalUrl` in the message. JSON-encoded, so there's no XSS risk, but it can echo very long URLs. Consider truncating.
- Helmet's default CSP is designed for HTML. That's harmless for a JSON API; a stricter `default-src 'none'` is possible.
- `shutdown()` can be triggered twice (SIGINT then SIGTERM) and will call `server.close` twice. Add a guard flag.
- `env.ts` calls `process.exit(1)` at import time, which makes it hard to test (see §4). It also uses `error.flatten()`, which is deprecated in Zod 4 in favour of `z.flattenError(error)`.
- CI doesn't run `npm audit` yet. Add it (see §7). On 2026-12-07, `npm audit fix` updated two transitive dev dependencies of ESLint (`cross-spawn` 7.0.6 → 7.1.2, critical, Windows-only command injection; `minimatch` 11.0.9 → 11.0.10, low). `npm audit` then reported 0 vulnerabilities, and production dependencies had none to begin with.
- The dependency set is small and current (Express 5, helmet 8, pino 10), which keeps the attack surface small.

### Future security checklist (once auth and the DB land)

- argon2id password hashing; constant-time comparisons; generic "invalid credentials" messages.
- Short-lived access JWTs (around 15 min) plus rotating, revocable refresh tokens stored hashed. Prefer `HttpOnly; Secure; SameSite` cookies over localStorage.
- Parameterized queries or an ORM only; never string-built SQL.
- IDOR protection: every entry query is scoped by `user_id`.
- Use UUIDs for entry IDs to prevent enumeration.
- Account deletion and data export.

---

## 9. Production Readiness Assessment

| Dimension               | Score (0–5) | Notes                                                                                                       |
| ----------------------- | ----------- | ----------------------------------------------------------------------------------------------------------- |
| Functionality           | 0           | Only health endpoints exist                                                                                 |
| Code structure          | 4           | Clean layering, app/server split, strict TS                                                                 |
| Configuration           | 3           | Zod-validated env; missing `.env.example`, DB, CORS and secrets config                                      |
| Observability           | 2.5         | pino and request IDs are good; error serialization is broken, there are no metrics, and readiness is a stub |
| Error handling          | 1.5         | Envelope is good; malformed JSON → 400 and oversized body → 413; no `AppError`/Zod mapping yet              |
| Security                | 1           | helmet and body limit only; CORS is open, and there's no auth, rate limiting or encryption                  |
| Testing                 | 3           | 20 tests, all passing, coverage thresholds enforced; env and logger untested                                |
| Code quality tooling    | 4           | ESLint, Prettier and typecheck pass; no pre-commit hooks                                                    |
| Containerization        | 3.5         | Multi-stage, non-root, healthcheck, graceful stop verified; no DB service yet                               |
| CI/CD                   | 2           | CI workflow passes locally; hosted runs blocked by account Actions restriction; no audit step, no CD        |
| Documentation           | 0.5         | 3-line README                                                                                               |
| Version control hygiene | 1.5         | Stale build artifacts removed; M1–M5 work committed in logical commits and pushed                           |

Scores for Testing, Code quality tooling, Containerization, CI/CD, Documentation and Version control hygiene were updated on 2026-12-07. The other dimensions are unchanged because the application code hasn't changed.

**Overall: not production-ready.**

**Production blockers:** no core features, no auth, no persistence, open CORS, no rate limiting, and CI not yet run on GitHub (blocked by an account-level Actions restriction).

**What's good:** the foundations (env validation, structured logging, graceful shutdown, testable app module, strict TS) are the right ones. Moving from here to production is additive work; nothing needs to be rewritten.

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

### Phase 3: Persistence (2–3 days)

1. Choose a DB layer (e.g. Drizzle or Kysely with `pg`, or Prisma). Add `DATABASE_URL` to the env schema.
2. Set up migrations, with `users` and `entries` tables (UUID PKs, `user_id` FK and index, timestamps).
3. Make `/health/ready` run a `SELECT 1` and return 503 on failure; close the pool during graceful shutdown.
4. Repository-layer integration tests against real Postgres (Testcontainers or a compose test DB).

### Phase 4: Authentication (3–4 days)

1. Register, login, refresh, logout, and `GET /me`.
2. argon2id hashing, JWT access tokens, rotating hashed refresh tokens in HttpOnly cookies.
3. `requireAuth` middleware; rate limiting on `/auth/*` (fixes S3).
4. Zod request schemas plus a `validate()` middleware.
5. Full auth test suite.

### Phase 5: Diary features (3–5 days)

1. Entries CRUD with ownership scoping on every query (IDOR tests).
2. Pagination (cursor-based), sorting, and optionally tags and search.
3. Encryption at rest for entry title and body (fixes S4).
4. OpenAPI spec and Swagger UI; full README (setup, env vars, endpoints, architecture).

### Phase 6: Production operations (ongoing)

1. Choose a deploy target; add a CD workflow with environment secrets.
2. Metrics (`prom-client` `/metrics`) and/or OpenTelemetry tracing; log shipping.
3. Backups and restore drills for Postgres; secret rotation.
4. Account deletion and data export (privacy compliance).
5. Load test the main endpoints; set SLOs.

---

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
