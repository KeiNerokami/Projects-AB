const {
  DatabaseIntegrityError,
  InputValidationError,
  validateBoundQuery
} = require('../secUnit');

class DatabaseOperationError extends Error {
  constructor(message = 'Database operation failed.', code = 'DATABASE_ERROR') {
    super(message);
    this.name = 'DatabaseOperationError';
    this.code = code;
  }
}

class UnsupportedDatabaseOperationError extends Error {
  constructor(operation, databaseType) {
    super(`The ${operation} operation is not supported by the ${databaseType} driver.`);
    this.name = 'UnsupportedDatabaseOperationError';
    this.code = 'UNSUPPORTED_DATABASE_OPERATION';
  }
}

function normalizeError(error) {
  const code = error?.code;
  if (code === 'SQLITE_CONSTRAINT_UNIQUE' ||
      code === 'ER_DUP_ENTRY' ||
      code === '23505' ||
      code === 2601 || code === 2627 ||
      code === 11000 ||
      /duplicate key|unique constraint/i.test(error?.message || '')) {
    const duplicate = new DatabaseOperationError('User already exists.', 'USER_EXISTS');
    return duplicate;
  }
  if (error instanceof InputValidationError ||
      error instanceof DatabaseIntegrityError ||
      error instanceof UnsupportedDatabaseOperationError) return error;
  if (code === 'INPUT_VALIDATION_ERROR') {
    const validationError = new InputValidationError(error.message);
    if (error.findings) validationError.findings = error.findings;
    return validationError;
  }
  if (error instanceof DatabaseOperationError) return error;
  return new DatabaseOperationError();
}

function runSafely(operation) {
  try {
    const result = operation();
    if (result && typeof result.then === 'function') {
      return result.catch(error => { throw normalizeError(error); });
    }
    return result;
  } catch (error) {
    throw normalizeError(error);
  }
}

function validateSql(databaseType, query, parameters) {
  return validateBoundQuery({ databaseType, query, parameters });
}

function normalizeResult(rows = [], rowCount = rows.length, lastInsertId = null) {
  return { rows, rowCount: Number(rowCount) || 0, lastInsertId };
}

function unsupported(operation, databaseType) {
  throw new UnsupportedDatabaseOperationError(operation, databaseType);
}

function normalizeUserId(row) {
  if (!row) return row;
  const id = Number(row.Id);
  return {
    ...row,
    Id: Number.isSafeInteger(id) ? id : row.Id,
    createdon: row.createdon instanceof Date ? row.createdon.toISOString() : row.createdon
  };
}

module.exports = {
  DatabaseOperationError,
  UnsupportedDatabaseOperationError,
  normalizeError,
  normalizeResult,
  normalizeUserId,
  runSafely,
  unsupported,
  validateSql
};
