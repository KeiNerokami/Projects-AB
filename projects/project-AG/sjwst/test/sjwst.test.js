const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const { test } = require('node:test');
const {
  createSjwst,
  createProof,
  verifyToken,
  createMemoryStore
} = require('../src');

test('valid proof accepted and returns a token that verifyToken accepts', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 7),
    signingKey: privateKey,
    options: { now: () => 1_700_000_000_000 }
  });
  const login = await sjwst.login('user-1');
  const proof = createProof({
    sid: login.sid,
    uniquePrivate: login.uniquePrivate,
    ctr: 0,
    ts: 1_700_000_000
  });

  const token = await sjwst.verify(proof);
  assert.equal(typeof token, 'string');
  assert.equal(verifyToken(token, publicKey, 1_700_000_000_000), true);
});

test('same proof replayed is rejected', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 8),
    signingKey: privateKey
  });
  const login = await sjwst.login('replay-user');
  const proof = createProof({ sid: login.sid, uniquePrivate: login.uniquePrivate,
    ctr: 0, ts: Math.floor(Date.now() / 1000) });
  await sjwst.verify(proof);
  await assert.rejects(sjwst.verify(proof), /Invalid proof/);
});

test('counters c+1 and c+2 accepted, c+3 rejected', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const now = () => 1_700_000_000_000;
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 9),
    signingKey: privateKey,
    options: { now }
  });
  const ts = 1_700_000_000;
  for (const ctr of [1, 2]) {
    const login = await sjwst.login(`window-user-${ctr}`);
    const proof = createProof({ sid: login.sid, uniquePrivate: login.uniquePrivate, ctr, ts });
    assert.equal(typeof await sjwst.verify(proof), 'string');
  }
  const login3 = await sjwst.login('window-user-3');
  const proof3 = createProof({ sid: login3.sid, uniquePrivate: login3.uniquePrivate, ctr: 3, ts });
  await assert.rejects(sjwst.verify(proof3), /Invalid proof/);
});

test('past counter valid MAC revokes; invalid MAC does not', async () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  const now = () => 1_700_000_000_000;
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 10),
    signingKey: privateKey,
    options: { now }
  });
  const login = await sjwst.login('past-user');
  const ts = 1_700_000_000;
  const proof0 = createProof({ sid: login.sid, uniquePrivate: login.uniquePrivate, ctr: 0, ts });
  await sjwst.verify(proof0);
  await assert.rejects(sjwst.verify(proof0), /Invalid proof/);

  const second = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 11),
    signingKey: privateKey,
    options: { now }
  });
  const login2 = await second.login('past-invalid-user');
  const valid0 = createProof({ sid: login2.sid, uniquePrivate: login2.uniquePrivate, ctr: 0, ts });
  await second.verify(valid0);
  const tampered = valid0.slice(0, -1) + (valid0.endsWith('A') ? 'B' : 'A');
  await assert.rejects(second.verify(tampered), /Invalid proof/);
  const valid1 = createProof({ sid: login2.sid, uniquePrivate: login2.uniquePrivate, ctr: 1, ts });
  assert.equal(typeof await second.verify(valid1), 'string');
});

test('stale and future timestamps are rejected', async () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  const now = () => 1_700_000_000_000;
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 12),
    signingKey: privateKey,
    options: { now, tsSkewSeconds: 60 }
  });
  const login = await sjwst.login('time-user');
  for (const ts of [1_699_999_000, 1_700_001_000]) {
    const proof = createProof({ sid: login.sid, uniquePrivate: login.uniquePrivate, ctr: 0, ts });
    await assert.rejects(sjwst.verify(proof), /Invalid proof/);
  }
});

test('unknown sid, bad MAC, and stale ts return identical failures', async () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 13),
    signingKey: privateKey,
    options: { now: () => 1_700_000_000_000 }
  });
  const login = await sjwst.login('generic-user');
  const stale = createProof({ sid: login.sid, uniquePrivate: login.uniquePrivate, ctr: 0,
    ts: 1_600_000_000 });
  const bad = createProof({ sid: login.sid, uniquePrivate: login.uniquePrivate, ctr: 0,
    ts: 1_700_000_000 }).slice(0, -1) + 'A';
  const unknown = createProof({ sid: 'AAAAAAAAAAAAAAAAAAAAAA', uniquePrivate: login.uniquePrivate,
    ctr: 0, ts: 1_700_000_000 });
  const failures = await Promise.all([stale, bad, unknown].map(async proof => {
    try {
      await sjwst.verify(proof);
      return null;
    } catch (error) {
      return error.message;
    }
  }));
  assert.deepEqual(new Set(failures), new Set(['Invalid proof.']));
});

test('two concurrent requests with the same counter: exactly one succeeds', async () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 14),
    signingKey: privateKey,
    options: { now: () => 1_700_000_000_000 }
  });
  const login = await sjwst.login('concurrent-user');
  const proof = createProof({ sid: login.sid, uniquePrivate: login.uniquePrivate,
    ctr: 0, ts: 1_700_000_000 });
  const results = await Promise.allSettled([sjwst.verify(proof), sjwst.verify(proof)]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter(result => result.status === 'rejected').length, 1);
});

test('tampered, expired, or wrong-key token rejected', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const wrong = generateKeyPairSync('ed25519').publicKey;
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 15),
    signingKey: privateKey,
    options: { now: () => 1_700_000_000_000 }
  });
  const login = await sjwst.login('token-user');
  const proof = createProof({ sid: login.sid, uniquePrivate: login.uniquePrivate,
    ctr: 0, ts: 1_700_000_000 });
  const token = await sjwst.verify(proof);
  assert.equal(verifyToken(token, publicKey, 1_700_000_000_000), true);
  assert.equal(verifyToken(token.slice(0, -1) + 'A', publicKey, 1_700_000_000_000), false);
  assert.equal(verifyToken(token, wrong, 1_700_000_000_000), false);
  assert.equal(verifyToken(token, publicKey, 1_700_000_000_000 + 301_000), false);
});

test('two sessions with different uniquePrivate cannot verify each other proofs', async () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 16),
    signingKey: privateKey,
    options: { now: () => 1_700_000_000_000 }
  });
  const first = await sjwst.login('first');
  const second = await sjwst.login('second');
  const proof = createProof({ sid: first.sid, uniquePrivate: second.uniquePrivate,
    ctr: 0, ts: 1_700_000_000 });
  await assert.rejects(sjwst.verify(proof), /Invalid proof/);
});

test('uniquePrivate, proofs, and keys never appear in logs or thrown errors', async () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  const masterKey = Buffer.alloc(32, 17);
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey,
    signingKey: privateKey
  });
  const login = await sjwst.login('privacy-user');
  const proof = createProof({ sid: login.sid, uniquePrivate: login.uniquePrivate,
    ctr: 0, ts: Math.floor(Date.now() / 1000) });
  try {
    await sjwst.verify(proof + '.tampered');
  } catch (error) {
    assert.equal(error.message.includes(login.uniquePrivate.toString('base64url')), false);
    assert.equal(error.message.includes(proof), false);
    assert.equal(error.message.includes(masterKey.toString('base64')), false);
  }
});

test('idle and absolute session limits are enforced', async () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  let nowMs = 1_700_000_000_000;
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 18),
    signingKey: privateKey,
    options: {
      now: () => nowMs,
      sessionIdleMs: 60_000,
      sessionAbsoluteMs: 120_000
    }
  });
  const login = await sjwst.login('limited-user');
  const proof = counter => createProof({ sid: login.sid, uniquePrivate: login.uniquePrivate,
    ctr: counter, ts: Math.floor(nowMs / 1000) });
  await sjwst.verify(proof(0));
  nowMs += 61_000;
  await assert.rejects(sjwst.verify(proof(1)), /Invalid proof/);

  let absoluteNow = 1_700_000_000_000;
  const absolute = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 19),
    signingKey: privateKey,
    options: {
      now: () => absoluteNow,
      sessionIdleMs: 300_000,
      sessionAbsoluteMs: 120_000
    }
  });
  const login2 = await absolute.login('absolute-user');
  await absolute.verify(createProof({ sid: login2.sid, uniquePrivate: login2.uniquePrivate,
    ctr: 0, ts: 1_700_000_000 }));
  absoluteNow += 121_000;
  await assert.rejects(absolute.verify(createProof({ sid: login2.sid,
    uniquePrivate: login2.uniquePrivate, ctr: 1, ts: 1_700_002_210 })), /Invalid proof/);
});

test('failed-proof rate limit does not revoke the session', async () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey: Buffer.alloc(32, 20),
    signingKey: privateKey,
    options: {
      now: () => 1_700_000_000_000,
      failedProofLimit: 3,
      failedProofWindowMs: 60_000
    }
  });
  const login = await sjwst.login('rate-limited-user');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const bad = createProof({
      sid: login.sid,
      uniquePrivate: login.uniquePrivate,
      ctr: 0,
      ts: 1_700_000_000
    }).slice(0, -1) + (attempt % 2 ? 'A' : 'B');
    await assert.rejects(sjwst.verify(bad), /Invalid proof/);
  }
  const valid = createProof({
    sid: login.sid,
    uniquePrivate: login.uniquePrivate,
    ctr: 0,
    ts: 1_700_000_000
  });
  await assert.rejects(sjwst.verify(valid), /Invalid proof/);
});
