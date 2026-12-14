# Pals Node

`pals-node` implements the PALs API modules in CommonJS Node.js while reusing
the database adapters, password hashing, and proof/token primitives from
`cysec` and `sjwst`.

## Modules

Authentication handles Argon2id password verification, verification codes,
MFA, password reset, and sessions. Accounts owns profiles, users, roles, and
pages. Learning owns requests, recommendations, connections, and sessions.
Schedule owns calendar events. Chat owns conversations, messages, reactions,
and announcements. Resources owns upload metadata/data, moderation, lifecycle,
and access. Feedback owns posts and votes. Support owns tickets and messages.
Analytics owns consent, events, and summaries. Developer owns administration,
moderation, database inspection, and matching policy.

## Persistence and routes

The shared `PalsState` table is written through cysec's existing meshdb
adapters. SQL providers are supported; provider-specific Redis, MongoDB, and
Supabase adapters require a separate state implementation. The route registry
covers public `/api/v1`, internal `/internal/v1`, service-health, and `/dev`
families.

Internal routes require `X-Pals-Host-Key`. Browser routes accept a
SJWST-backed bearer token or a persisted session identifier. Credential and
session data are excluded from developer table inspection.

## Security

Cysec's public/private Argon2id hashes remain server-only. SJWST signs
short-lived tokens with Ed25519 and keeps proof secrets server-side.
Verification delivery is an injected boundary; no email/SMS provider is
embedded. Secrets come from environment variables and are never committed.
