# secret-diary-backend

A secure, production-style REST API for a private diary application. Users register, log in and
manage diary entries that only they can see.

**Stack:** Node.js 22, TypeScript (strict, ESM), Express 5, PostgreSQL 17, Sequelize 6, Umzug
migrations, Zod, argon2id, JWT, pino, Vitest + Supertest, Docker Compose.

- [ARCHITECTURE.md](ARCHITECTURE.md): how the code is organised and why
- [LEARNING_GUIDE.md](LEARNING_GUIDE.md): the concepts behind it, with interview Q&A
- [PROJECT_ANALYSIS.md](PROJECT_ANALYSIS.md): status, security review, roadmap

## Quick start (Docker Compose)

```bash
cp .env.example .env
# Edit .env: set POSTGRES_PASSWORD (and the same password in DATABASE_URL), and JWT_SECRET:
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"

docker compose up -d --build --wait
curl http://localhost:3000/health/ready
```

Compose starts three services:

| Service    | What it does                                                                  |
| ---------- | ----------------------------------------------------------------------------- |
| `postgres` | PostgreSQL 17, data in the `postgres-data` volume, port bound to 127.0.0.1    |
| `migrate`  | One-shot job: `node dist/db/migrate.js up`, then exits                        |
| `api`      | Starts only after Postgres is healthy **and** migrations succeeded; port 3000 |

Stop with `docker compose stop` (data is kept). `docker compose down -v` would delete the
database volume.

## Local development

```bash
npm ci
cp .env.example .env               # then fill in the secrets as above
docker compose up -d postgres      # just the database
npm run db:migrate                 # apply migrations
npm run dev                        # http://localhost:3000, restarts on change
```

## Environment variables

| Variable         | Required | Default       | Notes                                                    |
| ---------------- | -------- | ------------- | -------------------------------------------------------- |
| `DATABASE_URL`   | yes      |               | `postgres://user:pass@host:5432/db`                      |
| `JWT_SECRET`     | yes      |               | At least 32 characters; random, never committed          |
| `JWT_EXPIRES_IN` | no       | `15m`         | Access token lifetime (`15m`, `1h`, ...)                 |
| `DB_POOL_MAX`    | no       | `10`          | Max pooled connections per process                       |
| `DB_SSL`         | no       | `false`       | `true` to require TLS to the database                    |
| `NODE_ENV`       | no       | `development` | `development`, `test` or `production`                    |
| `PORT`           | no       | `3000`        |                                                          |
| `LOG_LEVEL`      | no       | `info`        | `fatal` ... `trace`                                      |
| `POSTGRES_*`     | Compose  |               | `POSTGRES_USER/PASSWORD/DB/PORT` for the Compose DB only |

The app validates all of these at startup and exits with a list of invalid field names (never
values) if anything is wrong.

## API

All responses use one envelope:

```json
{ "success": true, "data": { } }
{ "success": false, "error": { "code": "DIARY_NOT_FOUND", "message": "Diary not found." }, "requestId": "..." }
```

| Method | Path                 | Auth   | Success | Purpose                                          |
| ------ | -------------------- | ------ | ------- | ------------------------------------------------ |
| GET    | `/health/live`       | none   | 200     | Process is up (never touches the DB)             |
| GET    | `/health/ready`      | none   | 200/503 | DB reachable?                                    |
| POST   | `/api/auth/register` | none   | 201     | `{ email, password }` → user + access token      |
| POST   | `/api/auth/login`    | none   | 200     | `{ email, password }` → user + access token      |
| GET    | `/api/auth/me`       | Bearer | 200     | Current user                                     |
| POST   | `/api/diaries`       | Bearer | 201     | `{ title, content }`                             |
| GET    | `/api/diaries`       | Bearer | 200     | `?page=1&limit=20` (limit max 100), newest first |
| GET    | `/api/diaries/:id`   | Bearer | 200     | One diary (404 if not yours)                     |
| PATCH  | `/api/diaries/:id`   | Bearer | 200     | `{ title?, content? }` (at least one)            |
| DELETE | `/api/diaries/:id`   | Bearer | 204     | Delete                                           |

Error codes: `VALIDATION_ERROR` (400, with `details: [{ path, message }]`), `INVALID_JSON` (400),
`UNAUTHORIZED` (401), `INVALID_CREDENTIALS` (401), `DIARY_NOT_FOUND` (404), `ROUTE_NOT_FOUND`
(404), `EMAIL_ALREADY_REGISTERED` (409), `PAYLOAD_TOO_LARGE` (413), `INTERNAL_SERVER_ERROR` (500).

### Example session

```bash
curl -s -X POST localhost:3000/api/auth/register -H 'content-type: application/json' \
  -d '{"email":"ana@example.com","password":"a long passphrase"}'

TOKEN=$(curl -s -X POST localhost:3000/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"ana@example.com","password":"a long passphrase"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.accessToken')

curl -s -X POST localhost:3000/api/diaries -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"title":"Day 1","content":"Dear diary..."}'

curl -s "localhost:3000/api/diaries?page=1&limit=10" -H "authorization: Bearer $TOKEN"
```

## Scripts

| Script                                        | What it does                                 |
| --------------------------------------------- | -------------------------------------------- |
| `npm run dev`                                 | Run from source with reload (tsx)            |
| `npm run build` / `start`                     | Compile to `dist/` / run the compiled server |
| `npm run db:migrate`                          | Apply pending migrations                     |
| `npm run db:migrate:undo`                     | Revert the most recent migration (one step)  |
| `npm run db:migrate:status`                   | List executed and pending migrations         |
| `npm test`                                    | All tests (needs PostgreSQL, see below)      |
| `npm run test:coverage`                       | Tests + coverage thresholds                  |
| `npm run lint` / `format:check` / `typecheck` | Static checks                                |

## Tests

Tests run against a **real PostgreSQL**. Start it with `docker compose up -d postgres`. The test
run uses `TEST_DATABASE_URL` if set, otherwise your `DATABASE_URL` with `_test` appended to the
database name; it refuses to run against a database whose name doesn't end in `_test`. Global
setup creates the test databases if missing and applies migrations. Tests create unique users per
test instead of wiping tables.

## Security notes

- Passwords: argon2id (salted, memory-hard). Never logged or returned.
- JWT: HS256 with a pinned algorithm, issuer and audience; 15 minute default lifetime.
- Ownership: every diary query is filtered by the caller's user id; other users' diaries are 404.
- Logs: SQL logging off; passwords, tokens, auth headers, request bodies and diary content are
  never logged (plus pino redaction as a safety net).
- Known gaps (see PROJECT_ANALYSIS.md §8): no rate limiting, open CORS, no refresh tokens or
  logout/revocation, diary content not encrypted at rest.
