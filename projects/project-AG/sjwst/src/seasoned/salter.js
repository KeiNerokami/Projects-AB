const { hkdf, base64urlEncode } = require('../security/secutil');
const { hmacSha256 } = require('./hmac');
const { MAC_INFO } = require('./salted/salt');
const { canonicalPayload } = require('./salted/jsonSalt');

function buildPayloadAndProof({ sid, uniquePrivate, ctr, ts }) {
  const payload = canonicalPayload({ sid, ctr, ts });
  const macKey = hkdf(uniquePrivate, MAC_INFO, 32);
  const hash = hmacSha256(macKey, Buffer.from(payload, 'utf8'));
  return base64urlEncode(payload) + '.' + base64urlEncode(hash);
}

module.exports = { buildPayloadAndProof };
