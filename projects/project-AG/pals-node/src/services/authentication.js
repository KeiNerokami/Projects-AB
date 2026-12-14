const crypto = require('node:crypto');
const { AtomicHasher } = require('../../../cysec/src/security/atomic');
const { createSjwst, createProof, createMemoryStore } = require('../../../sjwst/src');
const { assert } = require('../shared/errors');
const { ApiError } = require('../shared/errors');
const { randomId, timingEqual } = require('../shared/crypto');
const { createRecord, initialState } = require('../shared/model');
const { requireUser } = require('./common');

function createAuthenticationService({
  store,
  masterKey,
  signingKey,
  delivery = async () => {
    throw new ApiError(503, 'verification_delivery_failed', 'Verification delivery failed.');
  },
  now = () => Date.now()
}) {
  const hasher = new AtomicHasher();
  const sjwst = createSjwst({
    store: createMemoryStore(),
    masterKey,
    signingKey,
    options: { now }
  });

  async function state() {
    return (await store.read('pals')) || initialState();
  }

  async function save(next) {
    await store.write('pals', next);
  }

  function issueToken(userId) {
    return sjwst.login(userId).then(async login => {
      const proof = createProof({
        sid: login.sid,
        uniquePrivate: login.uniquePrivate,
        ctr: 0,
        ts: Math.floor(now() / 1000)
      });
      return sjwst.verify(proof);
    });
  }

  async function register({ email, password, role = 'student', status = 'active' }) {
    assert(typeof email === 'string' && email.includes('@'), 400, 'invalid_email', 'A valid email is required.');
    assert(typeof password === 'string' && password.length >= 8, 400, 'invalid_password', 'A strong password is required.');
    const current = await state();
    const existing = Object.values(current.users).find(user => user.email.toLowerCase() === email.toLowerCase());
    assert(!existing, 409, 'account_exists', 'An account already exists for that email.');
    const hash = await hasher.hash(password);
    const privateHash = await hasher.hash(hash);
    const user = createRecord('user', {
      email: email.toLowerCase(),
      hash,
      privateHash,
      role,
      status,
      profile: {},
      twoFactorEnabled: false
    });
    current.users[user.id] = user;
    await save(current);
    return publicUser(user);
  }

  async function login({ email, password }) {
    const current = await state();
    const user = Object.values(current.users).find(candidate =>
      candidate.email.toLowerCase() === String(email || '').toLowerCase());
    assert(user && user.status === 'active', 401, 'invalid_credentials', 'Invalid email or password.');
    const publicValid = await hasher.verify(user.hash, password);
    const privateValid = await hasher.verify(user.privateHash, user.hash);
    assert(publicValid && privateValid, 401, 'invalid_credentials', 'Invalid email or password.');
    const token = await issueToken(user.id);
    const session = createRecord('session', {
      userId: user.id,
      token,
      expiresAt: new Date(now() + 5 * 60_000).toISOString()
    });
    current.sessions[session.id] = session;
    await save(current);
    return { sessionId: session.id, token, user: publicUser(user) };
  }

  async function beginLogin(_context, { email, termsAccepted }) {
    assert(termsAccepted === true, 400, 'terms_required', 'Terms must be accepted.');
    const current = await state();
    const user = Object.values(current.users).find(candidate =>
      candidate.email.toLowerCase() === String(email || '').toLowerCase());
    if (user?.hash) {
      return { passwordRequired: true, accountExists: true };
    }
    const pending = createRecord('pending-login', {
      email: String(email || '').toLowerCase(),
      code: String(crypto.randomInt(0, 1_000_000)).padStart(6, '0'),
      attempts: 0,
      expiresAt: new Date(now() + 5 * 60_000).toISOString()
    });
    current.pending[`login:${pending.id}`] = pending;
    await save(current);
    try {
      await delivery({ email: pending.email, code: pending.code, pendingId: pending.id });
    } catch {
      delete current.pending[`login:${pending.id}`];
      await save(current);
      throw new Error('verification_delivery_failed');
    }
    return {
      verificationRequired: true,
      expiresInSeconds: 300,
      codeLength: 6,
      pendingId: pending.id
    };
  }

  async function verifyLogin(_context, { pendingId, code }) {
    const current = await state();
    const pending = current.pending[`login:${pendingId}`];
    assert(pending && Date.parse(pending.expiresAt) > now(), 410, 'verification_attempt_expired', 'The verification attempt expired.');
    assert(pending.attempts < 5, 410, 'verification_attempts_exceeded', 'The verification attempt limit was exceeded.');
    if (!timingEqual(pending.code, code)) {
      pending.attempts += 1;
      await save(current);
      assert(false, 400, 'invalid_verification_code', 'The verification code is invalid.');
    }
    let user = Object.values(current.users).find(candidate => candidate.email === pending.email);
    if (!user) {
      user = createRecord('user', {
        email: pending.email,
        role: 'student',
        status: 'active',
        profile: {},
        twoFactorEnabled: false
      });
      current.users[user.id] = user;
    }
    delete current.pending[`login:${pendingId}`];
    const token = await issueToken(user.id);
    const session = createRecord('session', {
      userId: user.id,
      token,
      expiresAt: new Date(now() + 8 * 60 * 60_000).toISOString()
    });
    current.sessions[session.id] = session;
    await save(current);
    return { sessionId: session.id, token, user: publicUser(user), passwordSetupRequired: !user.hash };
  }

  async function resendLogin(_context, { pendingId }) {
    const current = await state();
    const pending = current.pending[`login:${pendingId}`];
    assert(pending && Date.parse(pending.expiresAt) > now(), 410, 'verification_attempt_expired', 'The verification attempt expired.');
    pending.code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    pending.attempts = 0;
    pending.expiresAt = new Date(now() + 5 * 60_000).toISOString();
    await save(current);
    try {
      await delivery({ email: pending.email, code: pending.code, pendingId });
    } catch {
      throw new ApiError(503, 'verification_delivery_failed', 'Verification delivery failed.');
    }
    return { expiresInSeconds: 300, codeLength: 6 };
  }

  async function passwordLogin(_context, { email, password }) {
    const current = await state();
    const user = Object.values(current.users).find(candidate =>
      candidate.email.toLowerCase() === String(email || '').toLowerCase());
    assert(user?.hash && user.status === 'active', 401, 'invalid_credentials', 'Invalid email or password.');
    assert(await hasher.verify(user.hash, password), 401, 'invalid_credentials', 'Invalid email or password.');
    const pending = createRecord('pending-login', {
      email: user.email,
      code: String(crypto.randomInt(0, 1_000_000)).padStart(6, '0'),
      attempts: 0,
      expiresAt: new Date(now() + 5 * 60_000).toISOString()
    });
    current.pending[`login:${pending.id}`] = pending;
    await save(current);
    try {
      await delivery({ email: pending.email, code: pending.code, pendingId: pending.id });
    } catch {
      delete current.pending[`login:${pending.id}`];
      await save(current);
      throw new ApiError(503, 'verification_delivery_failed', 'Verification delivery failed.');
    }
    return {
      verificationRequired: true,
      expiresInSeconds: 300,
      codeLength: 6,
      pendingId: pending.id
    };
  }

  async function authenticate(token) {
    if (!token) return null;
    const current = await state();
    const session = Object.values(current.sessions).find(candidate =>
      timingEqual(candidate.token, token) && Date.parse(candidate.expiresAt) > now());
    if (!session) return null;
    const user = current.users[session.userId];
    return user && user.status === 'active' ? publicUser(user) : null;
  }

  async function authenticateSession(sessionId) {
    const current = await state();
    const session = current.sessions[sessionId];
    if (!session || Date.parse(session.expiresAt) <= now()) return null;
    const user = current.users[session.userId];
    return user && user.status === 'active' ? publicUser(user) : null;
  }

  async function logout(context) {
    const user = requireUser(context);
    const current = await state();
    for (const session of Object.values(current.sessions)) {
      if (session.userId === user.id) delete current.sessions[session.id];
    }
    await save(current);
    return { loggedOut: true };
  }

  async function session(context) {
    return requireUser(context);
  }

  async function adminLogin(_context, { email, password, mfaCode }) {
    const current = await state();
    const user = Object.values(current.users).find(candidate =>
      candidate.email.toLowerCase() === String(email || '').toLowerCase());
    assert(user && ['admin', 'developer'].includes(user.role) && user.status === 'active',
      401, 'invalid_credentials', 'Invalid credentials.');
    assert(await hasher.verify(user.hash, password), 401, 'invalid_credentials', 'Invalid credentials.');
    if (user.twoFactorEnabled) {
      assert(verifyTotp(user.mfaSecret, mfaCode, now()), 401, 'mfa_required', 'A valid MFA code is required.');
    }
    const token = await issueToken(user.id);
    const session = createRecord('session', {
      userId: user.id,
      token,
      expiresAt: new Date(now() + 5 * 24 * 60 * 60_000).toISOString(),
      trustedAdmin: true
    });
    current.sessions[session.id] = session;
    await save(current);
    return { sessionId: session.id, token, user: publicUser(user) };
  }

  async function setPassword(context, { password }) {
    const user = requireUser(context);
    assert(typeof password === 'string' && password.length >= 8, 400, 'invalid_password', 'A strong password is required.');
    return updateUser(user.id, async record => {
      record.hash = await hasher.hash(password);
      record.privateHash = await hasher.hash(record.hash);
    });
  }

  async function changePassword(context, { currentPassword, password }) {
    const user = requireUser(context);
    const current = await state();
    const record = current.users[user.id];
    assert(await hasher.verify(record.hash, currentPassword), 401, 'invalid_password', 'The current password is invalid.');
    record.hash = await hasher.hash(password);
    record.privateHash = await hasher.hash(record.hash);
    await save(current);
    return { changed: true };
  }

  async function resetRequest(_context, { email }) {
    const current = await state();
    const user = Object.values(current.users).find(candidate =>
      candidate.email.toLowerCase() === String(email || '').toLowerCase());
    if (!user) return { accepted: true };
    const token = randomId('reset');
    current.pending[`reset:${token}`] = {
      userId: user.id,
      expiresAt: new Date(now() + 30 * 60_000).toISOString()
    };
    await save(current);
    return { accepted: true };
  }

  async function resetConfirm(_context, { token, password }) {
    assert(typeof token === 'string' && typeof password === 'string', 400, 'invalid_reset', 'A valid reset token and password are required.');
    const current = await state();
    const pending = current.pending[`reset:${token}`];
    assert(pending && Date.parse(pending.expiresAt) > now(), 410, 'reset_expired', 'The reset token is expired.');
    const user = current.users[pending.userId];
    assert(user, 404, 'account_not_found', 'The account was not found.');
    user.hash = await hasher.hash(password);
    user.privateHash = await hasher.hash(user.hash);
    delete current.pending[`reset:${token}`];
    await save(current);
    return { changed: true };
  }

  async function updateUser(userId, updater) {
    const current = await state();
    const user = current.users[userId];
    assert(user, 404, 'account_not_found', 'The account was not found.');
    await updater(user);
    user.updatedAt = new Date(now()).toISOString();
    await save(current);
    return publicUser(user);
  }

  function publicUser(user) {
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      profile: user.profile,
      twoFactorEnabled: user.twoFactorEnabled
    };
  }

  async function setupMfa(context) {
    const user = requireUser(context);
    const secret = crypto.randomBytes(20).toString('base64url');
    const current = await state();
    current.users[user.id].mfaSecret = secret;
    await save(current);
    return {
      otpauthUri: `otpauth://totp/PALs:${encodeURIComponent(user.email)}?secret=${secret}&issuer=PALs`,
      secret
    };
  }

  async function mfaStatus(context) {
    const user = requireUser(context);
    const current = await state();
    const record = current.users[user.id];
    return {
      enabled: record.twoFactorEnabled,
      setupRequired: !record.twoFactorEnabled
    };
  }

  async function confirmMfa(context, { code }) {
    const user = requireUser(context);
    const current = await state();
    const record = current.users[user.id];
    assert(verifyTotp(record.mfaSecret, code, now()), 401, 'invalid_mfa', 'The MFA code is invalid.');
    record.twoFactorEnabled = true;
    record.recoveryCodes = Array.from({ length: 10 }, () => randomId('recovery'));
    await save(current);
    return { enabled: true, recoveryCodes: record.recoveryCodes };
  }

  async function disableMfa(context, { code }) {
    const user = requireUser(context);
    const current = await state();
    const record = current.users[user.id];
    assert(verifyTotp(record.mfaSecret, code, now()), 401, 'invalid_mfa', 'The MFA code is invalid.');
    record.twoFactorEnabled = false;
    delete record.mfaSecret;
    await save(current);
    return { disabled: true };
  }

  function verifyTotp(secret, code, timestamp) {
    if (!secret || typeof code !== 'string') return false;
    const counter = Math.floor(timestamp / 30_000);
    for (let offset = -1; offset <= 1; offset += 1) {
      const buffer = Buffer.alloc(8);
      buffer.writeBigUInt64BE(BigInt(counter + offset));
      const digest = crypto.createHmac('sha1', Buffer.from(secret, 'base64url')).update(buffer).digest();
      const offsetByte = digest[digest.length - 1] & 15;
      const value = ((digest[offsetByte] & 127) << 24 |
        (digest[offsetByte + 1] << 16) |
        (digest[offsetByte + 2] << 8) |
        digest[offsetByte + 3]) % 1_000_000;
      if (timingEqual(String(value).padStart(6, '0'), code)) return true;
    }
    return false;
  }

  return {
    adminLogin,
    authenticate,
    authenticateSession,
    beginLogin,
    changePassword,
    confirmMfa,
    disableMfa,
    login,
    logout,
    mfaStatus,
    options() {
      return { accountType: 'local-school-account', termsRequired: true };
    },
    register,
    resendLogin,
    resetConfirm,
    resetRequest,
    passwordLogin,
    session,
    setPassword,
    setupMfa,
    verifyLogin,
    publicUser
  };
}

module.exports = { createAuthenticationService };
