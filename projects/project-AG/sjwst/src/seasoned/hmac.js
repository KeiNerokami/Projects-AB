const crypto = require('node:crypto');

function hmacSha256(key, payload) { return crypto.createHmac('sha256', key).update(payload).digest(); }

module.exports = { hmacSha256 };
