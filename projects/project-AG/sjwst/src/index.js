/**
 * Index somehow
 */

const crypto = require('node:crypto');
const { validateMasterKey, validateSigningKey, validatePublicKey,
  validateSid, validateCounter, validateTimestamp } = require('./security/keychecks');
const { randomBytes, base64urlEncode, base64urlDecode,
  hkdf, constantTimeEqual } = require('./security/secutil');
const { hmacSha256 } = require('./seasoned/hmac');
const { timestampFresh } = require('./seasoned/toh');
const { matchedCounter } = require('./seasoned/hotp');
const { atomicCompareAndSet } = require('./seasoned/atomic');
const { buildPayloadAndProof } = require('./seasoned/salter');
const { canonicalPayload, canonicalTokenPayload } = require('./seasoned/salted/jsonSalt');
const { MAC_INFO, STORE_INFO, createSid, createUniquePrivate } = require('./seasoned/salted/salt');
const { createSentry } = require('./security/sentry');

/**
 * Encrypts a session's uniquePrivate with AES-256-GCM under the master key,
 * so it is never stored in the clear.
 *
 * @param {Buffer} masterKey 32-byte server master key.
 * @param {Buffer} uniquePrivate 32-byte per-session secret.
 * @returns {{iv: string, tag: string, data: string}} base64url-encoded parts.
 */
function encryptPrivate(masterKey, uniquePrivate) {
  const iv = randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
  const encrypted = Buffer.concat([cipher.update(uniquePrivate), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: base64urlEncode(iv),
    tag: base64urlEncode(tag),
    data: base64urlEncode(encrypted)
  };
}

/**
 * Decrypts a value produced by encryptPrivate. Throws if the data was
 * tampered with (GCM tag mismatch) or the master key is wrong.
 *
 * @param {Buffer} masterKey 32-byte server master key.
 * @param {{iv: string, tag: string, data: string}} encrypted
 * @returns {Buffer} The 32-byte uniquePrivate.
 */
function decryptPrivate(masterKey, encrypted) {
  if (!encrypted || typeof encrypted !== 'object') throw new Error('Invalid session data.');
  const iv = base64urlDecode(encrypted.iv);
  const tag = base64urlDecode(encrypted.tag);
  const data = base64urlDecode(encrypted.data);
  const decipher = crypto.createDecipheriv('aes-256-gcm', masterKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

/**
 * Creates an in-memory sessions.
 * 
 * Intended for tests and development,
 * Use a real store in production.
 * 
 * @returns {object} The store.
 */
function createMemoryStore() {
  const records = new Map();
  const revoked = new Set();
  return {
    // Stores a new session record, returns its sid.
    async create(record) {
      if (!record || typeof record.sid !== 'string') throw new Error('Invalid session record.');
      records.set(record.sid, { ...record });
      return record.sid;
    },
    async get(sid) {
      if (revoked.has(sid)) return null;
      const record = records.get(sid);
      return record ? { ...record } : null;
    },
    /**
     * Updates and changes the counter from `expected` to `next` and returns true, or
     * returns false if the counter no longer equals `expected`. 
     */
    async compareAndSetCounter(sid, expected, next, nowMs = Date.now()) {
      const record = records.get(sid);
      if (!record || record.counter !== expected || revoked.has(sid)) return false;
      record.counter = next;
      record.lastUsedAt = nowMs;
      return true;
    },

    async revoke(sid) {
      revoked.add(sid);
      records.delete(sid);
    },
    async touch(sid, nowMs = Date.now()) {
      const record = records.get(sid);
      if (record) record.lastUsedAt = nowMs;
    }
  };
}

/**
 * Client-side helper: validates the inputs and builds a proof string of the
 * form base64url(payload) + "." + base64url(HMAC).
 *
 * @param {object} params
 * @param {string} params.sid Session id returned by login().
 * @param {Buffer} params.uniquePrivate 32-byte secret returned by login().
 * @param {number} params.ctr Counter value to prove.
 * @param {number} params.ts Timestamp in seconds.
 * @returns {string} The proof.
 */
function createProof({ sid, uniquePrivate, ctr, ts }) {
  if (!validateSid(sid)) throw new Error('sid has an invalid shape.');
  if (!validateCounter(ctr)) throw new Error('ctr has an invalid shape.');
  if (!validateTimestamp(ts)) throw new Error('ts has an invalid shape.');
  const privateBytes = Buffer.isBuffer(uniquePrivate) ? uniquePrivate : null;
  if (!privateBytes || privateBytes.length !== 32) throw new Error('uniquePrivate has an invalid shape.');
  return buildPayloadAndProof({ sid, uniquePrivate: privateBytes, ctr, ts });
}

/**
 * Verifies a signed token: its shape, canonical encoding, expiry, and
 * Ed25519 signature. Never throws.
 *
 * @param {string} token Token issued by verify().
 * @param {string|Buffer|crypto.KeyObject} publicKey Ed25519 public key.
 * @param {number} [nowMs] Current time in milliseconds.
 * @returns {boolean} True only if the token is well-formed, unexpired, and correctly signed.
 */
function verifyToken(token, publicKey, nowMs = Date.now()) {
  try {
    if (typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
    const payload = JSON.parse(base64urlDecode(parts[0]).toString('utf8'));
    if (!payload || typeof payload !== 'object' ||
        Object.keys(payload).sort().join(',') !== 'exp,sid,sub') return false;
    if (!validateSid(payload.sid) || typeof payload.sub !== 'string' ||
        !payload.sub || !validateTimestamp(payload.exp)) return false;
    // Re-encode the payload canonically so a re-ordered or padded copy of the
    // same data cannot pass as the signed original.
    const canonical = canonicalTokenPayload(payload);
    if (base64urlEncode(canonical) !== parts[0]) return false;
    if (!Number.isSafeInteger(nowMs) || payload.exp * 1000 <= nowMs) return false;
    const key = validatePublicKey(publicKey);
    const signature = base64urlDecode(parts[1]);
    if (signature.length !== 64) return false;
    return crypto.verify(null, Buffer.from(canonical, 'utf8'), key, signature);
  } catch {
    return false;
  }
}

/**
 * Configures SJWST and returns { login, verify }.
 *
 * @param {object} config
 * @param {object} config.store Session store (see createMemoryStore).
 * @param {Buffer|string} [config.masterKey] 32-byte key (raw, hex, or base64url).
 *   Falls back to the SJWST_MASTER_KEY environment variable.
 * @param {string|Buffer} [config.signingKey] Ed25519 private key.
 *   Falls back to the SJWST_SIGNING_KEY environment variable.
 * @param {object} [config.options] Overrides: now, window, tsSkewSeconds,
 *   tokenLifetimeSeconds, sessionIdleMs, sessionAbsoluteMs, failedProofLimit,
 *   failedProofWindowMs.
 */
function createSjwst({ store, masterKey, signingKey, options = {} }) {
  if (!store || typeof store.create !== 'function' || typeof store.get !== 'function' ||
      typeof store.compareAndSetCounter !== 'function' || typeof store.revoke !== 'function' ||
      typeof store.touch !== 'function') {
    throw new Error('store must implement the SJWST async interface.');
  }
  // Accept the master key as a Buffer, 64 hex characters, a base64url string,
  // or a raw string; validateMasterKey enforces the final 32-byte length.
  const masterSource = masterKey ?? process.env.SJWST_MASTER_KEY;
  let resolvedMasterKey = masterSource;
  if (typeof masterSource === 'string') {
    let decoded;
    if (/^[0-9a-fA-F]{64}$/.test(masterSource)) decoded = Buffer.from(masterSource, 'hex');
    else if (/^[A-Za-z0-9_-]{43,44}$/.test(masterSource)) decoded = Buffer.from(masterSource, 'base64url');
    else decoded = Buffer.from(masterSource);
    resolvedMasterKey = decoded;
  }
  const master = validateMasterKey(resolvedMasterKey);
  const signer = validateSigningKey(signingKey ?? process.env.SJWST_SIGNING_KEY);

  // Clock, injectable so tests can control time.
  const now = options.now || (() => Date.now());
  // How many counters ahead of the stored one are still accepted.
  const windowAhead = options.window ?? 2;
  // Maximum allowed difference between a proof's timestamp and the server clock.
  const skewSeconds = options.tsSkewSeconds ?? 60;
  const tokenLifetimeSeconds = options.tokenLifetimeSeconds ?? 300;
  const sessionIdleMs = options.sessionIdleMs ?? 30 * 60_000;
  const sessionAbsoluteMs = options.sessionAbsoluteMs ?? 12 * 60 * 60_000;
  const failedProofLimit = options.failedProofLimit ?? 10;
  const failedProofWindowMs = options.failedProofWindowMs ?? 60_000;
  if (!Number.isInteger(windowAhead) || windowAhead < 0 ||
      !Number.isInteger(skewSeconds) || skewSeconds < 0 ||
      !Number.isInteger(tokenLifetimeSeconds) || tokenLifetimeSeconds <= 0 ||
      !Number.isInteger(sessionIdleMs) || sessionIdleMs <= 0 ||
      !Number.isInteger(sessionAbsoluteMs) || sessionAbsoluteMs <= 0 ||
      !Number.isInteger(failedProofLimit) || failedProofLimit <= 0 ||
      !Number.isInteger(failedProofWindowMs) || failedProofWindowMs <= 0) {
    throw new Error('SJWST options contain an invalid value.');
  }
  // Tracks per-session failures, revocations, and idle/absolute lifetimes.
  const sentry = createSentry({
    now,
    failedProofLimit,
    failedProofWindowMs,
    sessionIdleMs,
    sessionAbsoluteMs
  });

  /**
   * Returns the one error used for every proof failure, so callers cannot
   * tell an unknown sid from a bad MAC, stale timestamp, or wrong counter.
   */
  function genericFailure() {
    return new Error('Invalid proof.');
  }

  /**
   * Creates a session for an already-authenticated user (the caller has
   * verified the password with cysec). Stores uniquePrivate encrypted.
   *
   * @param {string} userId Verified user id.
   * @returns {Promise<{sid: string, uniquePrivate: Buffer}>} The only time
   *   uniquePrivate is ever returned. Hand it to the client once and never log it.
   */
  async function login(userId) {
    if (typeof userId !== 'string' || userId.length === 0 ||
        userId.length > 1024) throw new Error('userId has an invalid shape.');
    const sid = createSid();
    const uniquePrivate = createUniquePrivate();
    const createdAt = now();
    await store.create({
      sid,
      userId,
      counter: 0,
      uniquePrivateEncrypted: encryptPrivate(master, uniquePrivate),
      createdAt,
      lastUsedAt: createdAt
    });
    return { sid, uniquePrivate };
  }

  /**
   * Verifies a proof, consumes its counter, and issues a signed token.
   * Every failure path throws the same generic error.
   *
   * @param {string} proof Proof built by createProof.
   * @returns {Promise<string>} Signed token for verifyToken.
   */
  async function verify(proof) {
    let sid;
    try {
      if (typeof proof !== 'string') throw genericFailure();
      const parts = proof.split('.');
      if (parts.length !== 2) throw genericFailure();
      const payloadBytes = base64urlDecode(parts[0]);
      const suppliedMac = base64urlDecode(parts[1]);
      if (suppliedMac.length !== 32) throw genericFailure();
      const payload = JSON.parse(payloadBytes.toString('utf8'));
      if (!payload || typeof payload !== 'object' ||
          Object.keys(payload).sort().join(',') !== 'ctr,sid,ts') throw genericFailure();
      sid = payload.sid;
      if (!validateSid(sid) || !validateCounter(payload.ctr) ||
          !validateTimestamp(payload.ts)) throw genericFailure();
      // Reject payloads that are not in canonical form.
      if (base64urlEncode(canonicalPayload(payload)) !== parts[0]) throw genericFailure();

      const session = await store.get(sid);
      if (!session || sentry.isRevoked(sid) || !sentry.validSession(session)) {
        // An expired session is revoked so it cannot be reused later.
        if (session) await store.revoke(sid);
        throw genericFailure();
      }
      if (sentry.isProofLimited(sid)) throw genericFailure();
      if (!timestampFresh(payload.ts, now(), skewSeconds)) {
        sentry.failedProof(sid);
        throw genericFailure();
      }

      const uniquePrivate = decryptPrivate(master, session.uniquePrivateEncrypted);
      if (uniquePrivate.length !== 32) throw genericFailure();
      const macKey = hkdf(uniquePrivate, MAC_INFO, 32);
      // Recomputes the expected HMAC for a given counter, reusing the
      // timestamp from the proof being checked.
      const recompute = counter => hmacSha256(
        macKey,
        Buffer.from(canonicalPayload({ sid, ctr: counter, ts: payload.ts }), 'utf8')
      );

      // Counter below the stored one: a pastHash was replayed. Revoke the
      // session only if the MAC is genuinely valid for that old counter,
      // otherwise anyone could kill sessions by sending junk.
      if (payload.ctr < session.counter) {
        if (constantTimeEqual(suppliedMac, recompute(payload.ctr))) {
          sentry.revoke(sid);
          await store.revoke(sid);
        } else {
          sentry.failedProof(sid);
        }
        throw genericFailure();
      }

      // Counter beyond the allowed look-ahead window.
      if (payload.ctr > session.counter + windowAhead) {
        sentry.failedProof(sid);
        throw genericFailure();
      }

      // Counter is inside the window: check the MAC (constant-time).
      const matched = matchedCounter(
        session.counter,
        session.counter + windowAhead,
        payload.ctr,
        suppliedMac,
        recompute
      );
      if (matched === null) {
        sentry.failedProof(sid);
        throw genericFailure();
      }

      // Consume the counter. If a concurrent request already advanced it,
      // this fails and the proof is rejected (single-use).
      const advanced = await atomicCompareAndSet(
        store,
        sid,
        session.counter,
        matched + 1,
        now()
      );
      if (!advanced) throw genericFailure();

      await store.touch(sid, now());
      // Issue the short-lived signed token (Ed25519, fixed algorithm, no header).
      const exp = Math.floor(now() / 1000) + tokenLifetimeSeconds;
      const tokenPayload = canonicalTokenPayload({ sub: session.userId, sid, exp });
      const signature = crypto.sign(null, Buffer.from(tokenPayload, 'utf8'), signer);
      return base64urlEncode(tokenPayload) + '.' + base64urlEncode(signature);
    } catch (error) {
      // Any failure is counted against the session and reported identically,
      // whatever the real cause was.
      if (typeof sid === 'string' && !sentry.isRevoked(sid)) {
        sentry.failedProof(sid);
      }
      throw error instanceof Error && error.message === 'Invalid proof.' ? error : genericFailure();
    }
  }

  return { login, verify };
}

module.exports = {
  createMemoryStore,
  createProof,
  createSjwst,
  verifyToken
};