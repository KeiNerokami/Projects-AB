const crypto = require('node:crypto');

function randomId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(18).toString('base64url')}`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { randomId, sha256, timingEqual };
