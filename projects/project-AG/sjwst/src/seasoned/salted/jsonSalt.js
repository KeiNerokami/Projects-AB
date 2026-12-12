function canonicalPayload(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('Invalid payload.');
  return JSON.stringify({ ctr: payload.ctr, sid: payload.sid, ts: payload.ts });
}

function canonicalTokenPayload(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('Invalid token payload.');
  return JSON.stringify({ exp: payload.exp, sid: payload.sid, sub: payload.sub });
}

module.exports = { canonicalPayload, canonicalTokenPayload };
