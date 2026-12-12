const { randomBytes } = require('node:crypto');
const {
  InputValidationError,
  inspectDatabaseInput,
  publicUser,
  validateCredentials
} = require('../database/secUnit');

function createPasswordAuth({ db, hasher }) {
  const dummyHash = hasher.hash(randomBytes(32).toString('hex'));
  const dummyPrivateHash = dummyHash.then(publicHash => hasher.hash(publicHash));

  return async function passwordAuth(req, res, next) {
    let credentials;
    try {
      credentials = validateCredentials(req.body);
      const finding = inspectDatabaseInput(credentials.user, db.currentType || db.type, 'user')[0];
      if (finding) {
        const error = new InputValidationError(finding.message);
        error.findings = [finding];
        throw error;
      }
    } catch (error) {
      if (error instanceof InputValidationError) {
        return res.status(400).json({ error: error.message });
      }
      return next(error);
    }

    try {
      const row = await db.findByUser(credentials.user);
      const publicHash = row ? row.hash : await dummyHash;
      const privateHash = row ? row.privateHash : await dummyPrivateHash;
      const [validPublicHash, validPrivateHash] = await Promise.all([
        hasher.verify(publicHash, credentials.password),
        hasher.verify(privateHash, publicHash)
      ]);
      if (!row || !validPublicHash || !validPrivateHash) {
        return res.status(401).json({ error: 'Invalid user or password.' });
      }

      req.authenticatedUser = publicUser(row);
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

module.exports = { createPasswordAuth };
