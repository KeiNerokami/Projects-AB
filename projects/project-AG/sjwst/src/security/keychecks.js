const crypto = require('node:crypto');

function validateMasterKey(masterKey) {
  const key = Buffer.isBuffer(masterKey) ? masterKey : Buffer.from(masterKey || '');
  if (key.length !== 32) throw new Error('masterKey must be 32 bytes.');
  return key;
}

function validateSigningKey(signingKey) {
  try {
    if (signingKey && signingKey.type === 'private' && signingKey.asymmetricKeyType === 'ed25519') {
      return signingKey;
    }
    const key = crypto.createPrivateKey(signingKey);
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('Signing key must be Ed25519.');
    return key;
  } catch {
    throw new Error('signingKey must be an Ed25519 private key.');
  }
}

function validatePublicKey(publicKey) {
  try {
    if (publicKey && publicKey.type === 'public' && publicKey.asymmetricKeyType === 'ed25519') {
      return publicKey;
    }
    const key = crypto.createPublicKey(publicKey);
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('Public key must be Ed25519.');
    return key;
  } catch {
    throw new Error('publicKey must be an Ed25519 public key.');
  }
}

function validateSid(sid) {
  if (typeof sid !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(sid)) return false;
  return Buffer.from(sid, 'base64url').length === 16;
}

function validateCounter(counter) { return Number.isSafeInteger(counter) && counter >= 0 && counter <= 0x7fffffff; }

function validateTimestamp(timestamp) { return Number.isSafeInteger(timestamp) && timestamp >= 0; }

module.exports = { validateCounter, validateMasterKey, validatePublicKey, validateSid, validateSigningKey, validateTimestamp };
