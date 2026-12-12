# SJwST
**Seasoned Json with Salted Token v1.0**


<p align="center"><sub>Developed by a hungry guy who can't sleep at night.</sub></p>
<center>

[![GitHub](https://img.shields.io/badge/GitHub-KeiNerokami-black?style=for-the-badge&logo=github)](https://github.com/KeiNerokami)
[![Email](https://img.shields.io/badge/Email-ReiMe-red?style=for-the-badge&logo=gmail)](mailto:unknown.bit.609@gmail.com)

</center>



SJWST (Seasoned Json with Salted Token) is a CommonJS Node.js library for
turning a cysec-verified user id into a short-lived, Ed25519-signed session
token. It uses only `node:crypto`, and because i love myself so much it has no third-party dependencies what so ever.

## Public API

```js
const {
  createSjwst,
  createProof,
  createMemoryStore,
  verifyToken
} = require('sjwst');

const sjwst = createSjwst({
  store: createMemoryStore(),
  masterKey: Buffer.alloc(32), // supply 32 bytes from secret configuration
  signingKey: privateEd25519Key, // KeyObject or PEM
  options: {}
});

const login = await sjwst.login('verified-user-id');
// login = { sid, uniquePrivate }; return and transmit both exactly once

const proof = createProof({
  sid: login.sid,
  uniquePrivate: login.uniquePrivate,
  ctr: 0,
  ts: Math.floor(Date.now() / 1000)
});

const token = await sjwst.verify(proof);
const valid = verifyToken(token, publicEd25519Key);
```

## Flow

1. Cysec verifies the password and passes only the verified user id to
   `login(userId)`.
2. `login` creates a random 16-byte sid and random 32-byte uniquePrivate,
   encrypts uniquePrivate with AES-256-GCM under the 32-byte master key, and
   stores the encrypted session with counter `0`.
3. The client derives an MAC key with HKDF-SHA256 using
   `uniquePrivate` and info `sjwst/v1/mac`.
4. The client canonicalizes `{ sid, ctr, ts }`, HMAC-SHA256s it, and sends
   `base64url(canonical-payload).base64url(mac)`.
5. SJWST validates shape and timestamp, derives the same MAC key, checks the
   counter window atomically, and marks counters through the matched counter
   as consumed.
6. A replay of a past counter with a valid MAC revokes the session. A replay
   with an invalid MAC counts as a failed proof and does not revoke.
7. SJWST signs compact JSON
   `{ sub, sid, exp }` with the fixed Ed25519 algorithm and returns
   `base64url(json).base64url(signature)`.

Unknown sid, bad MAC, stale timestamps, and counters outside the window use
the same `Invalid proof.` error. Proof and key material are never included in
logs or errors.

## Options

| Option | Default | Purpose |
| --- | ---: | --- |
| `window` | `2` | Accept counters `c`, `c+1`, and `c+2`. |
| `tsSkewSeconds` | `60` | Maximum absolute timestamp skew. |
| `tokenLifetimeSeconds` | `300` | Final Ed25519 token lifetime. |
| `sessionIdleMs` | `1,800,000` | Session expires after this idle period. |
| `sessionAbsoluteMs` | `43,200,000` | Absolute session lifetime. |
| `failedProofLimit` | `10` | Failed proofs allowed in the failure window. |
| `failedProofWindowMs` | `60,000` | Failed-proof rate-limit window. |
| `now` | `Date.now` | Clock seam for testing and controlled deployments. |

> [!NOTE]
> - `masterKey` may be a 32-byte Buffer or 64-character hex/base64url string.
> - `signingKey` may be an Ed25519 PEM or KeyObject. Environment fallbacks are
> - `SJWST_MASTER_KEY` and `SJWST_SIGNING_KEY`. Never commit real values.

## Store interface

The in-memory store implements:

```js
{
  create(record),
  get(sid),
  compareAndSetCounter(sid, expected, next),
  revoke(sid),
  touch(sid, nowMs)
}
```

The in-memory store is for local use and tests. It does not connect to cysec
or another database.

## Verifying tokens in other services

Provide only the Ed25519 public key to `verifyToken`. It returns `true` for a
well-formed, signed, unexpired token and `false` for a tampered, expired,
wrong-key, or malformed token. The compact payload contains no algorithm
header; Ed25519 is fixed. Services must bind `sub` and `sid` to their own
authorization policy.

## Threat model

- **Database leak:** A leaked store copy exposes encrypted uniquePrivate
  blobs and session metadata, but not plaintext uniquePrivate without the
  master key. It also reveals user id and counter metadata; it does not expose
  cysec passwords or password hashes.
- **Stolen proof:** A valid in-window proof can mint one token in the
  short proof/timestamp window. Reuse then becomes replay behavior and can
  revoke the session if the stolen proof uses a valid past counter.
- **Replayed pastHash:** A past counter carrying a valid MAC revokes the
  session as reuse is detected. A past counter with an invalid MAC does not
  revoke and only contributes to failed-proof rate limiting.
- **Junk traffic:** Invalid proofs are counted by sid and never revoke merely
  because a proof is malformed or bad.

UniquePrivate, proofs, master keys, and signing private keys must remain
outside logs, analytics, responses, and source control.
