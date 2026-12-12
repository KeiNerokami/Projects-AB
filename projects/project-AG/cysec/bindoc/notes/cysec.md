# Cysec

Cysec is a small Node.js/Express password registration and verification service.
It stores account records through a configurable database backend. It is a
credential-verification backend, not a complete session or authorization system.
Database access is routed through provider-specific drivers under
`src/database/dblib/`.

## Registration and login

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Reports whether the HTTP API is ready. |
| `POST` | `/api/auth/register` | Registers a user and stores public and private Argon2id hashes. |
| `POST` | `/api/users` | Legacy registration alias for `/api/auth/register`. |
| `POST` | `/api/auth/login` | Verifies the password and both stored hashes. |

`POST /api/auth/register` accepts a `user` and `password`. The legacy
`POST /api/users` route uses the same registration handler. Usernames are
normalized and checked as either a valid username or email address. Passwords
must be 12-1024 UTF-8 bytes; the service validates their length without
trimming or transforming them. Registration is limited to five attempts per
request IP address per minute.

`POST /api/auth/login` checks the same credentials. A successful response
contains only public account fields. Unknown users and incorrect passwords
receive the same generic unauthorized response; the service performs a dummy
Argon2id verification for an unknown user to reduce timing differences. Login
is limited to ten attempts per request IP address per 15 minutes.

## Password storage

The service hashes passwords with Argon2id using a fresh random 16-byte salt
for every hash, a 65,536 KiB memory cost, a time cost of three iterations, one
parallel lane, and a 32-byte output. The encoded Argon2id verifier includes
its salt and parameters, so only that verifier is stored; the original
password is not stored or returned. Password hashes are stable one-way
verifiers, not public/private key pairs, reversible encryption, or
time-varying values.
Registration also stores a separate Argon2id private hash. The public hash
is Argon2-hashed from the password for login; the private hash is
Argon2-hashed from the encoded public hash. Login succeeds only when the
public hash verifies the submitted password and the private hash verifies
the public hash. The public API returns neither hash.

## Configuration and database drivers

Copy `.env.example` to `.env`; `.env` is ignored by git and must contain no
committed credentials. `config.example.yaml` supplies committed defaults,
while `.env` supplies selected database and listener overrides. The listener
defaults to port `65532` on `localhost`, with the
`localhost` and `127.0.0.1` hostnames allowed for browser CORS. Database
configuration is under `database`; its default is SQLite at
`./data/cysec.db`. Supported types are `sqlite`, `mariadb`, `postgresql`,
`mssql`, `redis`, `mongo`, `turso`, `d1`, `neon`, and `supab`. See
`config.example.yaml` and `.env.example` for provider-specific fields and
defaults.

Configuration parsing uses `dotenv`; process environment variables take
precedence over `.env` values. Provider packages are declared in
`package.json`, but `meshdb.js` requires only the selected driver's module.

Each `src/database/dblib/<type>.js` exports a `createDriver` factory. Drivers
implement user lookup/creation, query/read/write, health checking, transactions
where their provider supports the exposed transaction model, and close. They
normalize result shapes and errors, and clearly reject unsupported operations.
SQL values are bound separately; MongoDB and Redis use structured operations
and arguments rather than interpolated query strings. Only the configured
driver package is loaded. Install the matching package when selecting a
non-SQLite provider; Cloudflare D1 uses an injected runtime binding.
The Supabase driver expects the `User` table and its case-insensitive unique
constraint to be provisioned with Supabase schema tooling. For D1, supply the
runtime binding as `start({ databaseOptions: { binding: env.DB } })`; D1
account identifiers and API credentials do not replace the runtime binding.
D1 batches use an array of `{ query, parameters }` operations rather than a
callback transaction. Driver switching changes the active connection and does
not copy data; prepare target data before changing configuration.

`src/autoRoller.js` asynchronously polls `.env` changes, prepares and
health-checks a candidate driver without interrupting the active one, switches
atomically when ready, drains old in-flight calls, and closes the old driver.
Initialization failures leave the active database serving requests.

To add a provider, add its type and options to the example configuration and
`.env.example`,
create a `dblib/<type>.js` implementing the same driver methods, register the
type in `src/config.js`, add provider-aware checks to `src/database/secUnit.js`,
and document and test the adapter. Keep request data parameterized/structured
and use the normalized finding format, including its database-type context.

## User records and input handling

The `"User"` table stores `Id`, `User`, `hash`, and `createdon`. `User` is
unique case-insensitively. Database reads and writes use prepared statements;
stored rows are checked for valid shape, SQL statements are parameterized, and
SQLite runs an integrity check at startup. `src/database/secUnit.js` retains
the original credential validators and provides database-aware checks for SQL
injection patterns, MongoDB operators, and Redis argument controls. Findings
use a common format with the selected database type as context. Usernames are
normalized and allowlisted, while passwords are validated without alteration.

The default SQLite database is `./data/cysec.db`. Its containing directory is
restricted to owner access (`0700`) and the database file to owner read/write
(`0600`). Database and config files are excluded from source control because
they may contain sensitive credential verifiers or credentials.

## Boundaries

The API binds to `localhost:65532` by default. Remote use should go through the
application's HTTPS reverse proxy. A successful login currently returns
verified public user data but does not issue a session cookie or access token;
the host application must use its existing session mechanism to authorize
later requests. Vite provides a development page and proxies `/api` requests
to the local API.