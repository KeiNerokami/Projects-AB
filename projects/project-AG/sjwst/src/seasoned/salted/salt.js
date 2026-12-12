const { randomBytes } = require('../../security/secutil');
const MAC_INFO = 'sjwst/v1/mac';
const STORE_INFO = 'sjwst/v1/store';

function createSid() { return randomBytes(16).toString('base64url'); }

function createUniquePrivate() { return randomBytes(32); }

module.exports = { MAC_INFO, STORE_INFO, createSid, createUniquePrivate };
