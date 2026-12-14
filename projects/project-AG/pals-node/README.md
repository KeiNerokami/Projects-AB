# Pals Node

`pals-node` is a CommonJS Node.js counterpart to the PALs REST modules. It
uses the database adapters from `../cysec`, the password hashing from
`../cysec`, and the proof/token implementation from `../sjwst`. It does not
modify either project.

The service exposes public, internal, health, and developer routes for:

- authentication
- accounts
- learning requests, matching, connections, and sessions
- schedule
- chat
- resources
- feedback
- support
- analytics
- developer administration

## Run

```bash
cp .env.example .env
npm test
npm start
```

The default database is SQLite at `./data/pals-node.db`. The server listens on
`127.0.0.1:8432`. `PALS_HOST_KEY` protects `/internal/v1/*` routes.
`PALS_MASTER_KEY` is a 32-byte key, and `PALS_SIGNING_KEY` is an Ed25519
private key. If omitted, the process generates ephemeral keys; production
deployments must supply stable secrets.

No real credentials are stored in source. Keep `.env` and `config.yaml` out of
version control.

## Persistence

`src/shared/store.js` creates a `PalsState` table through
`cysec/src/database/meshdb.js`. The state is serialized as JSON and updated
atomically within the Node process. Supported SQL providers are SQLite,
MariaDB, PostgreSQL, MSSQL, Turso, D1, and Neon. Redis, MongoDB, and
Supabase are intentionally rejected because their current cysec adapters
expose provider-specific operations rather than the SQL state interface.

D1 requires a runtime binding passed to `start({ databaseOptions: { binding } })`.
The public `start()` entrypoint does not create or authenticate a cloud
database.

## Authentication and sessions

Cysec's Argon2id hasher stores a public hash and a private hash. Login requires
both checks. SJWST creates a per-session proof chain and a short-lived Ed25519
token. The API accepts either `Authorization: Bearer <token>` or
`X-Pals-Session: <session-id>`.

Verification delivery is injected through the service factory. The default
delivery callback fails with `verification_delivery_failed`; production
applications must provide an approved email or SMS delivery adapter.

## Route behavior

`src/routes.js` contains the route registry. The server uses Node's built-in
HTTP module and no third-party runtime dependencies. Each module owns its
domain operations:

| Module | Responsibilities |
| --- | --- |
| authentication | Registration, password login, verification, MFA, reset, sessions |
| accounts | Profiles, users, roles, pages |
| learning | Requests, recommendations, connections, learning sessions |
| schedule | Calendar events |
| chat | Conversations, messages, reactions, announcements |
| resources | Resource lifecycle, uploads, moderation, access |
| feedback | Posts and up/down votes |
| support | Tickets, agents, and messages |
| analytics | Consent, event recording, summaries |
| developer | Administration, moderation, database inspection, matching policy |

The route registry preserves the public `/api/v1`, internal `/internal/v1`,
service-health, and `/dev` route families. Internal routes require
`X-Pals-Host-Key`. Credential and session tables are excluded from developer
table inspection.

## Security boundaries

- Password hashes, private hashes, proof secrets, signing keys, and host keys
  never appear in API responses or logs.
- Internal routes require a constant-time host-key comparison.
- Session and token checks fail generically.
- User-controlled identifiers are validated before use.
- Database writes use the existing adapter's parameterized query interface.
- Upload data is stored only as application state; production deployments
  should use dedicated object storage and enforce size/type policy.

## Tests

```bash
npm test
```

Tests cover route-handler completeness, password login and verification,
SJWST-backed sessions, persistent SQLite state, host-key protection, and one
core behavior for every module.
