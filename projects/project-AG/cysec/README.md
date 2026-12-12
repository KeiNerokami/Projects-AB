
# Cysec
**JustBored v2.0**

<p align="center"><sub>Its a cool password service</sub></p>
<center>

[![GitHub](https://img.shields.io/badge/GitHub-KeiNerokami-black?style=for-the-badge&logo=github)](https://github.com/KeiNerokami)
[![Email](https://img.shields.io/badge/Email-ReiMe-red?style=for-the-badge&logo=gmail)](mailto:unknown.bit.609@gmail.com)

</center>

This project is a small Node.js password-registration and verification
Rest API. Where it stores Argon2id password verifiers through a swappable database driver. 
<sub>(One isnt enough,unfortunately)</sub>

## Requirements
To start you must first have the required tools, for this project. If you are a manual builder grabbing this from this repo. Well congrats you have encountered by ranting pit.

> [!NOTE]
> If you're a beginner who somehow stubled upon this ancient tombstone, then dont forget to `cd` to your working directory.

If this is setup by your Agentic AI then they can somehow make sense of my shenanigans. Anyhow, make sure to use Node.js 22 or newer for this project. And run these:

```bash
npm install
npm test
npm run build
npm start 
```

Copy `.env.example` to `.env` to customize the listener and database.
The defaults are:
- port `65532` 
- host `localhost`
- database `SQLite` and its local database is at `./data/cysec.db`.

> [!IMPORTANT]
> Missing values inherit from `config.example.yaml`. `.env` selects the database
> and supplies provider-specific settings. The existing `HOST`, `PORT`, and
> `SEC_DB_PATH` environment variables remain supported.


> [!NOTE]
> The allowed-site list contains hostnames (not origins); matching browser
origins may use any port. It is a [CORS policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS), not an [authentication](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Authentication#authentication_schemes) boundary.

## Database drivers

[`src/database/meshdb.js`](src/database/meshdb.js) preserves `createMeshDb(path)` SQLite API and
provides a manageable API for configured drivers. Each driver exposes user
operations plus normalized `query`, `read`, `write`, `transaction`,
`healthCheck`, and `close` operations. SQL values must always be passed as
separate bound parameters. 

MongoDB accepts structured operations, Redis accepts
a command plus an argument array. And Supabase accepts structured table
operations, but raw provider query languages are not concatenated from request
input. 

An Unsupported transaction style fail explicitly. As Supabase requires the
`User` table and its case-insensitive unique constraint to be provisioned
through its schema tooling. D1 requires its runtime binding to be passed as
`start({ databaseOptions: { binding: env.DB } })`. But account credentials alone
don't create a D1 binding. 

D1 transactions accept a batch of `{ query,
parameters }` operations, but callback transactions are not supported by D1.
Changing the configured database switches traffic but does not copy records. &mdash;
It provisions the target database and its data before switching.

The Supabase `User` table must expose `Id`, `User`, `hash`, and `createdon`,
with a unique index on `lower("User")` to preserve case-insensitive account
uniqueness.

Drivers live under [`src/database/dblib/`](src/database/dblib/):
- `sqlite.js`
- `mariadb.js`
- `postgresql.js`
- `mssql.js`
- `redis.js`
- `mongo.js`
- `turso.js`
- `d1.js`
- `neon.js`
- `supab.js`

Only the configured driver's package is loaded at runtime. The SQLite default
uses the existing `better-sqlite3` dependency. Provider packages are declared
in `package.json`, and configuration values are parsed from `.env` by
`dotenv`. The package table lists the provider package for each database type:

| Type | Package |
| --- | --- |
| `mariadb` | `mysql2` |
| `postgresql` | `pg` |
| `mssql` | `mssql` |
| `redis` | `redis` |
| `mongo` | `mongodb` |
| `turso` | `@libsql/client` |
| `d1` | Cloudflare D1 runtime binding (no package) |
| `neon` | `@neondatabase/serverless` |
| `supab` | `@supabase/supabase-js` |

Database changes in `.env` are detected asynchronously. The service opens
and health-checks the configured driver before switching, continues serving
requests on the current driver while it prepares, drains in-flight operations,
and then closes the old driver. A failed configution leaves the active driver
unchanged.

To add a driver, add its type and example options in
[`config.example.yaml`](config.example.yaml) and [`.env.example`](.env.example).

implement the common methods in `src/database/dblib/<type>.js`, register the
type in `src/config.js`, implement its input checks in `src/database/secUnit.js`,
and add driver-focused tests and documentation. Use parameterized operations
and normalized errors/results; never assemble executable statements from
untrusted input.

Vite's development page runs separately with `npm run dev:vite`; it proxies
`/api` calls to the configured API host and port.

## API

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Reports whether the HTTP API is ready. |
| `POST` | `/api/auth/register` | Registers a user and stores public and private Argon2id hashes. |
| `POST` | `/api/users` | Legacy registration alias for `/api/auth/register`. |
| `POST` | `/api/auth/login` | Verifies the password and both stored hashes. |

Register a user:

```http
POST /api/auth/register
Content-Type: application/json

{"user":"student_1","password":"a long unique password"}
```

`POST /api/users` remains as a compatibility alias.

Check credentials:

```http
POST /api/auth/login
Content-Type: application/json

{"user":"student_1","password":"a long unique password"}
```

| Behavior | Response code | Result |
| --- | --- | --- |
| Successful registration | `201` | Returns the created public user fields. |
| Duplicate username | `409` | Returns a duplicate-user error. |
| Invalid registration input | `400` | Returns a validation error. |
| Incorrect or unknown credentials | `401` | Returns the same generic authentication error. |
| Registration or login rate limit exceeded | `429` | Returns a rate-limit error. |
| Successful login | `200` | Returns public user fields only. |
| Session or access token | — | Is not issued. |
| Stateful application routes | — | Require a reviewed session mechanism. |

**Session or access token:** A session or access token maintains authentication
state across later requests. Cysec does not issue either one.

**Stateful application routes:** Routes that remember authentication or
authorization state must use a reviewed session mechanism before they are
protected by this API.

## Password and database model

The `"User"` record has `Id`, `User`, `hash`, `privateHash`, and `createdon` fields. A
case-insensitive unique constraint/index prevents duplicate usernames. SQL
drivers use parameterized statements, and stored rows are validated before use.

Passwords are validated but never trimmed or otherwise sanitized, because
changing password bytes would change the credential. Usernames are normalized
and restricted to a small allowlist. Argon2id creates a random salt for each
password, but its encoded verifier (including salt and cost parameters) is stored
as `hash`. 

The public and private verifiers are never returned by the API.
Registration stores a second Argon2id `privateHash` and its input is the encoded
public hash. Login verifies the password against the public hash and then
verifies the public hash against the private hash. 

Both checks must succeed. Otherwise Neither hash is returned. These hashes remain stable so they can be checked
again; the private hash is derived from the public hash rather than being a
public/private encryption keypair. The configured Argon2id time cost makes
each hash computationally expensive.

> [!NOTE]
> The server binds to `localhost` by default. For remote use, keep it behind an
HTTPS reverse proxy, configure trusted proxy behavior deliberately, and use a
proper session/token flow rather than exposing the login response as a session.

<center> &mdash; <strong>KeiNerokami</strong>.</center>
