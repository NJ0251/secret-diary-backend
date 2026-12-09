# Learning Guide

This guide explains the concepts behind this project in the order a request meets them. Each
section points to the file where the idea lives, so you can read the explanation and then the code.

---

## 1. Request lifecycle

Follow `PATCH /api/diaries/:id` with body `{"title":"New"}`:

1. **TCP/HTTP:** Node's HTTP server (`src/server.ts`, `app.listen`) receives the request.
2. **`requestId`:** reuses the client's `x-request-id` or generates a UUID, and puts it on the
   response header and in `res.locals`.
3. **`helmet`:** adds security headers (`X-Content-Type-Options`, HSTS, CSP...).
4. **`cors`:** adds CORS headers (currently open to all origins).
5. **`express.json({ limit: "100kb" })`:** parses JSON into `req.body`; bad JSON → 400, too big → 413.
6. **`pino-http`:** logs one line when the response finishes (method, URL, status, time,
   request id; the `Authorization` header is redacted).
7. **Router:** `/api/diaries` → `diaryRouter`.
8. **`authenticate`:** verifies the JWT and sets `req.userId`, or throws a 401 `AppError`.
9. **Handler:** `diaryIdSchema.parse(req.params)` and `updateDiarySchema.parse(req.body)` (Zod
   throws on bad input) → `diaryService.updateDiary(userId, id, changes)`.
10. **Service:** `Diary.findOne({ where: { id, userId } })`; if nothing matches, throw 404, else
    `diary.update(changes)`.
11. **Sequelize → pg → PostgreSQL:** a pooled connection runs a parameterised `UPDATE`.
12. **Response:** `{ success: true, data: { diary } }` with status 200.
13. **If anything threw:** Express 5 skips to `errorHandler`, which turns the error into the JSON
    error envelope with the right status.

## 2. Express middleware

A middleware is a function `(req, res, next)`. It can:

- modify `req`/`res` and call `next()` to pass control on (`requestId`),
- end the response (`notFound`), or
- throw / call `next(err)` to jump to the **error middleware**, which has four parameters
  `(err, req, res, next)` (`errorHandler`).

**Order matters.** Middleware runs in the order it's registered with `app.use`. The request id
must come first so every later log line has it; `notFound` must come after all routes;
`errorHandler` must be last.

Middleware can be global (`app.use(helmet())`), per router (`diaryRouter.use(authenticate)`
protects every diary route), or per route (`authRouter.get("/me", authenticate, handler)`).

**Express 5 detail:** if an `async` handler's promise rejects, Express 5 forwards the error to the
error handler automatically. In Express 4 you needed `try/catch` + `next(err)` or a wrapper.

## 3. PostgreSQL and Sequelize

**PostgreSQL** is a relational database: data in tables, with constraints (`NOT NULL`, `UNIQUE`,
foreign keys) enforced by the database itself, and ACID transactions.

**Sequelize** is an ORM: JavaScript classes (`User`, `Diary`) map to tables, and methods like
`Diary.findAndCountAll({ where, limit, offset })` become SQL. It always sends values as parameters
or properly escaped literals, which prevents SQL injection.

Key points in this project (`src/db/sequelize.ts`, `src/models/`):

- **`underscored: true`:** JS `userId` ↔ SQL `user_id`.
- **Connection pool:** opening a DB connection is slow (TCP + TLS + auth), so the pool keeps up to
  `DB_POOL_MAX` connections open and lends them to queries. Too small → requests queue; too big →
  you exhaust Postgres's `max_connections` across many app instances.
- **`logging: false`:** Sequelize logs every SQL statement with its values by default. In a diary
  app that would write diary content and password hashes into the logs.
- **`toPublic()`:** models decide exactly which fields leave the API, so `passwordHash` can't leak
  by accident.

## 4. Migrations

A migration is a versioned, ordered script that changes the schema: `up` applies it, `down` undoes
it. Files live in `src/db/migrations/`, and Umzug records which ones ran in `sequelize_meta`.

**Why not `sequelize.sync()`?** `sync` makes tables match the models, but it can't rename a column
safely, can't migrate data, isn't reviewable, and `sync({ force/alter })` can drop data. Migrations
are code-reviewed, repeatable in every environment, and reversible.

Rules of thumb:

- Never edit a migration that has already run anywhere; add a new one.
- Every `up` has a `down` (this repo's test runs down → up → down to prove it).
- Run migrations as a separate deploy step (here: the Compose `migrate` service) before the new
  app version starts, not inside every app instance on boot.

## 5. Password hashing

Never store passwords; store a **slow, salted hash**.

- **Salt:** a random value per password, so equal passwords get different hashes and precomputed
  (rainbow) tables are useless. argon2 stores it inside the hash string
  (`$argon2id$v=19$m=65536,t=3,p=4$<salt>$<hash>`).
- **Slow and memory-hard:** argon2id uses 64 MiB of RAM per hash here. An attacker with a
  stolen database can only try a small number of guesses per second, and GPUs don't help much.
- **Why not SHA-256?** It's designed to be fast; billions of guesses per second on a GPU.
- **Login without user enumeration:** for an unknown email we still run a verify against a dummy
  hash, and both failures return the same 401 message.

Code: `src/auth/password.ts`, `src/services/auth.service.ts`.

## 6. JWT authentication

A JWT is `base64url(header).base64url(payload).signature`. The server signs
`{ sub: userId, iss, aud, iat, exp }` with `JWT_SECRET` (HMAC-SHA256). Anyone can **read** a JWT,
but only the holder of the secret can **create a valid one**, so never put secrets in the payload.

Flow: login → client stores the token → sends `Authorization: Bearer <token>` → `authenticate`
verifies the signature and expiry and trusts `sub` as the user id. No session lookup is needed.

Hardening in `src/auth/token.ts`:

- `algorithms: ["HS256"]` rejects `alg: none` and algorithm-confusion attacks (tested).
- `issuer`/`audience` are checked, so tokens minted for another service are rejected.
- Short lifetime (15 min) limits the damage of a stolen token.

**Trade-off:** JWTs can't be revoked before they expire. Real systems add refresh tokens (stored
hashed, rotated, revocable) and logout. Not built yet; see PROJECT_ANALYSIS.md.

## 7. Diary ownership checks

**Authentication** = who are you. **Authorization** = what are you allowed to touch.

The classic bug is **IDOR** (Insecure Direct Object Reference): `GET /diaries/123` returns
diary 123 to anyone who's logged in. The fix here (`src/services/diary.service.ts`):

```ts
Diary.findOne({ where: { id, userId } }); // userId comes from the verified JWT
```

- The owner filter is part of the query itself, so there is no "load, then forget to check" path.
- Someone else's diary returns **404, not 403**, so attackers can't tell which ids exist.
- `userId` is never taken from the body; `z.strictObject` rejects an injected `userId` field.
- UUID ids aren't sequential, so they can't be enumerated.

Tests: `tests/diaries.test.ts` → "cross-user access is denied".

## 8. Docker and Docker Compose

**Docker image** = a filesystem plus a start command. The `Dockerfile` has 3 stages: build
TypeScript → install production-only deps → copy both into a small runtime image that runs as
the non-root `node` user, with a `HEALTHCHECK` on `/health/live`.

**Docker Compose** (`compose.yaml`) runs several containers as one app:

- `postgres`: official image, data in a named volume (survives restarts), healthcheck with
  `pg_isready`, port bound to `127.0.0.1` only.
- `migrate`: same image as the API, runs migrations once and exits.
- `api`: `depends_on` Postgres **healthy** and migrate **completed successfully**.

Inside Compose, containers reach each other by service name (`postgres:5432`). `localhost` inside
a container means that container itself.

`docker compose stop` sends SIGTERM. The app closes the HTTP server, then the DB pool, and exits 0
(`src/server.ts`). Exec-form `CMD ["node", ...]` makes node PID 1 so it actually receives the
signal.

## 9. Testing

- **Vitest** runs tests; **Supertest** sends HTTP requests to the exported `app` without opening a
  port.
- **Integration tests over mocks:** auth and diary tests hit a real PostgreSQL, so they catch real
  problems (unique constraint, FK cascade, SQL, middleware order) that mocks would hide.
- **Isolation without wiping:** each test registers users with random emails, so test files run in
  parallel and no `TRUNCATE` is needed.
- **Safety:** global setup refuses any database whose name doesn't end in `_test`.
- **What's covered:** register/login/me, duplicate email, invalid credentials, validation,
  forged / `alg:none` / expired tokens, CRUD, pagination, cross-user read/update/delete denial,
  readiness 503, migration reversibility.
- **Coverage thresholds** (`vitest.config.ts`) fail the run if coverage drops.

Run: `docker compose up -d postgres && npm test`.

## 10. Interview questions

**Q1. Why hash passwords with argon2id instead of encrypting them or using SHA-256?**
Encryption is reversible: whoever has the key has every password. A hash is one-way. SHA-256 is
fast, which helps attackers brute-force a leaked database. argon2id is deliberately slow and
memory-hard, with a random per-password salt, so each guess is expensive and precomputed tables
don't work. It's the OWASP-recommended default.

**Q2. How do you stop one user from reading another user's diary?**
Every diary query is scoped by the authenticated user id from the verified JWT:
`WHERE id = ? AND user_id = ?`. The client never supplies the owner id. A diary owned by someone
else returns 404 rather than 403, so its existence isn't revealed. Integration tests log in as two
users and assert that B can't read, update or delete A's diary.

**Q3. JWTs are stateless. What are the downsides and how would you handle logout?**
A JWT stays valid until it expires, even after logout or a password change. Mitigations: short
access-token lifetime (15 min here), plus a refresh token stored hashed in the DB that's rotated
on each use and deleted on logout, so revocation is possible. For immediate revocation you can
add a token version on the user row, or a denylist of token ids.

**Q4. Why migrations instead of `sequelize.sync()`?**
Migrations are explicit, versioned, reviewed and reversible, and they run identically in every
environment. `sync` guesses changes from models, can't do data migrations or safe renames, and
with `alter`/`force` can destroy data. Here migrations run as a separate Compose job before the
API starts.

**Q5. What's the difference between `/health/live` and `/health/ready`?**
Liveness answers "is the process alive?" If it fails, the orchestrator restarts the container,
so it must not depend on the DB; otherwise a DB outage would cause restart loops. Readiness
answers "can I serve traffic?" It checks the DB and returns 503 when it's down, so the load
balancer stops sending requests but doesn't kill the container. Both are tested.
