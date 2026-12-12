# SJWST

SJWST turns a cysec-verified user id into a per-session proof chain and a
five-minute Ed25519-signed token. It uses only `node:crypto` and an optional
in-memory store.

## API

| Function | Purpose |
| --- | --- |
| `createSjwst({...})` | Creates login and proof verification operations. |
| `login(userId)` | Creates an encrypted session and returns `{ sid, uniquePrivate }` once. |
| `createProof({...})` | Builds a canonical payload plus HMAC-SHA256 proof. |
| `verify(proof)` | Atomically consumes a counter and returns the final token. |
| `verifyToken(token, publicKey)` | Verifies an Ed25519 token without minting it. |

## Flow

Cysec verifies credentials, then calls `login(verifiedUserId)`. SJWST creates a
random 16-byte sid and 32-byte uniquePrivate, encrypts uniquePrivate with
AES-256-GCM under a 32-byte master key, and stores `{ sid, userId, counter,
encryptedUniquePrivate, createdAt, lastUsedAt }`.

The client canonicalizes `{ sid, ctr, ts }`, derives
`HKDF-SHA256(uniquePrivate, "sjwst/v1/mac")`, and HMAC-SHA256s the canonical
payload. It submits `base64url(payload).base64url(mac)`.

SJWST validates shape and timestamp, recomputes the MAC for counters `c` through
`c+2`, and atomically advances the counter. Counters less than `c` are past:
a valid MAC revokes the session; an invalid MAC is only rate-limited. Unknown
sid, bad MAC, stale timestamp, and out-of-window counter return the same generic
failure.

The final token is `base64url(json).base64url(signature)`, with fixed Ed25519
signing and JSON `{ sub, sid, exp }`; it has no algorithm header.

## Defaults

Window: two ahead; timestamp skew: 60 seconds; token lifetime: five minutes;
idle lifetime: 30 minutes; absolute lifetime: 12 hours; failed-proof limit:
10 per minute. These are configurable in `createSjwst({ options })`.

Keys come from options or `SJWST_MASTER_KEY`/`SJWST_SIGNING_KEY`. Use a 32-byte
master key and Ed25519 PEM or key objects.

## Threat model

- Store leak: exposes encrypted uniquePrivate, sid, user id, and counters;
  plaintext uniquePrivate requires the master key. It does not expose cysec
  passwords or password hashes.
- Stolen proof: usable briefly within its timestamp and counter window.
- Past replay: valid MAC revokes the session; invalid MAC only adds to
  failed-proof rate limiting.
- Junk traffic: malformed proofs do not revoke sessions.

Other services verify tokens with the Ed25519 public key only. Public-key
holders cannot mint SJWST tokens.
