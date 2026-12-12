function createSentry(options = {}) {
  const failed = new Map();
  const revoked = new Set();
  const limit = options.failedProofLimit ?? 10;
  const windowMs = options.failedProofWindowMs ?? 60_000;
  const idleMs = options.sessionIdleMs ?? 30 * 60_000;
  const absoluteMs = options.sessionAbsoluteMs ?? 12 * 60 * 60_000;
  const now = options.now || (() => Date.now());

  function validSession(session) {
    if (!session || revoked.has(session.sid)) return false;
    const current = now();
    return current - session.lastUsedAt <= idleMs &&
      current - session.createdAt <= absoluteMs;
  }

  function revoke(sid) { revoked.add(sid); }

  function isRevoked(sid) { return revoked.has(sid); }

  function failedProof(sid) {
    const current = now();
    let entries = failed.get(sid) || [];
    entries = entries.filter(timestamp => current - timestamp < windowMs);
    entries.push(current);
    failed.set(sid, entries);
    return entries.length >= limit;
  }

  function clearFailed(sid) {
    failed.delete(sid);
  }

  function isProofLimited(sid) { const current = now(); let entries = failed.get(sid) || []; entries = entries.filter(timestamp => current - timestamp < windowMs); failed.set(sid, entries); return entries.length >= limit; }

  return { clearFailed, failedProof, isProofLimited, isRevoked, revoke, validSession };
}

module.exports = { createSentry };
