const crypto = require('node:crypto');

function hkdf(key, info, length = 32) {
  const inputKey = Buffer.isBuffer(key) ? key : Buffer.from(key || '');
  if (inputKey.length === 0) throw new TypeError('HKDF key must not be empty.');
  if (typeof info !== 'string' || info.length === 0) throw new TypeError('HKDF info must not be empty.');
  const prk = crypto.createHmac('sha256', Buffer.alloc(32)).update(inputKey).digest();
  const infoBuffer = Buffer.from(info, 'utf8');
  const output = Buffer.alloc(length);
  let previous = Buffer.alloc(0);
  let offset = 0;
  let block = 1;
  while (offset < length) {
    const hmac = crypto.createHmac('sha256', prk);
    hmac.update(previous).update(infoBuffer).update(Buffer.from([block]));
    previous = hmac.digest();
    const needed = Math.min(previous.length, length - offset);
    previous.copy(output, offset, 0, needed);
    offset += needed;
    block += 1;
  }
  return output;
}

function randomBytes(length) { return crypto.randomBytes(length); }

function base64urlEncode(value) { return Buffer.isBuffer(value) ? value.toString('base64url') : Buffer.from(value).toString('base64url'); }

function base64urlDecode(value) {
  if (typeof value !== 'string' || value.length === 0 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('Invalid encoded value.');
  }
  return Buffer.from(value, 'base64url');
}

function constantTimeEqual(left, right) {
  const a = Buffer.isBuffer(left) ? left : Buffer.from(left);
  const b = Buffer.isBuffer(right) ? right : Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { base64urlDecode, base64urlEncode, constantTimeEqual, hkdf, randomBytes };
