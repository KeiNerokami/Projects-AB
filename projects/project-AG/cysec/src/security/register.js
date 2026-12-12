const {
  InputValidationError,
  inspectDatabaseInput,
  normalizeUser,
  publicUser,
  validatePassword
} = require('../database/secUnit');

function createRegistrationHandler({ db, hasher }) {
  return async function register(req, res, next) {
    try {
      const user = normalizeUser(req.body?.user);
      const finding = inspectDatabaseInput(user, db.currentType || db.type, 'user')[0];
      if (finding) {
        const error = new InputValidationError(finding.message);
        error.findings = [finding];
        throw error;
      }
      const password = validatePassword(req.body?.password);
      const hash = await hasher.hash(password);
      const privateHash = await hasher.hash(hash);
      const row = await db.createUser(user, hash, privateHash);
      return res.status(201).json({ user: publicUser(row) });
    } catch (error) {
      if (error instanceof InputValidationError) {
        return res.status(400).json({ error: error.message });
      }
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || error.code === 'USER_EXISTS') {
        return res.status(409).json({ error: 'User already exists.' });
      }
      return next(error);
    }
  };
}

module.exports = { createRegistrationHandler };
