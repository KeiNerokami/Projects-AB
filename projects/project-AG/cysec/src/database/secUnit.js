const USER_PATTERN = /^[a-zA-Z0-9._-]{3,32}$/;
const EMAIL_PATTERN = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;
const ARGON2ID_HASH_PATTERN = /^\$argon2id\$v=\d+\$m=\d+,t=\d+,p=\d+\$/;
const MAX_PASSWORD_BYTES = 1024;
const MIN_PASSWORD_BYTES = 12;
const { DATABASE_TYPES } = require('../config');
const SUPPORTED_DATABASE_TYPES = new Set(DATABASE_TYPES);

class InputValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InputValidationError';
  }
}

class DatabaseIntegrityError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DatabaseIntegrityError';
  }
}

function normalizeUser(value) {
  if (typeof value !== 'string') {
    throw new InputValidationError('User must be a string.');
  }

  const user = value.normalize('NFKC').trim();
  if (!USER_PATTERN.test(user) && !(user.length <= 254 && EMAIL_PATTERN.test(user))) {
    throw new InputValidationError('User must be a valid username or email address.');
  }

  return user;
}

function validatePassword(value) {
  if (typeof value !== 'string') {
    throw new InputValidationError('Password must be a string.');
  }

  const byteLength = Buffer.byteLength(value, 'utf8');
  if (byteLength < MIN_PASSWORD_BYTES || byteLength > MAX_PASSWORD_BYTES) {
    throw new InputValidationError(`Password must be ${MIN_PASSWORD_BYTES}-${MAX_PASSWORD_BYTES} UTF-8 bytes.`);
  }

  return value;
}

function validateCredentials(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new InputValidationError('A JSON object is required.');
  }

  return {
    user: normalizeUser(body.user),
    password: validatePassword(body.password)
  };
}

function validateUserRow(row) {
  if (!row || !Number.isSafeInteger(row.Id) || row.Id < 1 ||
      typeof row.User !== 'string' || typeof row.hash !== 'string' ||
      !ARGON2ID_HASH_PATTERN.test(row.hash) ||
      typeof row.privateHash !== 'string' ||
      !ARGON2ID_HASH_PATTERN.test(row.privateHash) ||
      typeof row.createdon !== 'string' ||
      Number.isNaN(Date.parse(row.createdon))) {
    throw new DatabaseIntegrityError('The user record is malformed.');
  }

  return row;
}

function normalizeDatabaseType(databaseType = 'sqlite') {
  if (!SUPPORTED_DATABASE_TYPES.has(databaseType)) {
    throw new InputValidationError('Unsupported database type.');
  }
  return databaseType;
}

function finding(databaseType, code, message, field = 'query') {
  return { databaseType, code, message, field, severity: 'error' };
}

function rejectWithFinding(databaseType, code, message, field = 'query') {
  const error = new InputValidationError(message);
  error.findings = [finding(databaseType, code, message, field)];
  throw error;
}

function inspectDatabaseInput(value, databaseType = 'sqlite', field = 'input') {
  const type = normalizeDatabaseType(databaseType);
  if (typeof value !== 'string') return [];

  if (type === 'mongo') {
    if (/\$(?:where|function|accumulator|expr)\b/i.test(value) ||
        /(?:^|[\s,{])\$[a-z][\w]*/i.test(value)) {
      return [finding(type, 'NOSQL_OPERATOR', 'MongoDB operator syntax is not accepted in user input.', field)];
    }
    return [];
  }

  if (type === 'redis' && /[\r\n\0]/.test(value)) {
    return [finding(type, 'REDIS_ARGUMENT', 'Redis command arguments cannot contain control characters.', field)];
  }

  if (['sqlite', 'mariadb', 'postgresql', 'mssql', 'turso', 'd1', 'neon', 'supab'].includes(type) &&
      /(?:--|\/\*|\*\/|;\s*(?:select|insert|update|delete|drop|alter|exec)\b|'\s*(?:or|and)\s+['"\d])/i.test(value)) {
    return [finding(type, 'SQL_INPUT_PATTERN', 'SQL-like syntax detected; keep user input in bound parameters.', field)];
  }

  return [];
}

function validateBoundQuery({ databaseType = 'sqlite', query, parameters = [] } = {}) {
  const type = normalizeDatabaseType(databaseType);
  if (['mongo', 'redis', 'supab'].includes(type)) {
    rejectWithFinding(
      type,
      'STRUCTURED_OPERATION_REQUIRED',
      `${type} queries must use the driver's structured operation interface.`
    );
  }
  if (typeof query !== 'string' || !query.trim()) {
    rejectWithFinding(type, 'INVALID_QUERY', 'A non-empty static query is required.');
  }
  if (!Array.isArray(parameters)) {
    rejectWithFinding(type, 'INVALID_PARAMETERS', 'Query parameters must be provided as an array.');
  }
  const findings = inspectDatabaseInput(query, type, 'query');
  if (findings.length) {
    const error = new InputValidationError(findings[0].message);
    error.findings = findings;
    throw error;
  }
  const placeholders = type === 'postgresql' || type === 'neon'
    ? [...query.matchAll(/\$(\d+)/g)].map(match => Number(match[1]))
    : [...query.matchAll(/\?/g)].map((_, index) => index + 1);
  if (placeholders.length !== parameters.length ||
      placeholders.some((number, index) => number !== index + 1)) {
    rejectWithFinding(
      type,
      'PARAMETER_MISMATCH',
      'Query placeholders must match the supplied parameter array.'
    );
  }
  return { databaseType: type, query, parameters };
}

function publicUser(row) {
  const validRow = validateUserRow(row);
  return {
    Id: validRow.Id,
    User: validRow.User,
    createdon: validRow.createdon
  };
}

module.exports = {
  DatabaseIntegrityError,
  InputValidationError,
  inspectDatabaseInput,
  normalizeDatabaseType,
  normalizeUser,
  rejectWithFinding,
  publicUser,
  validateCredentials,
  validateBoundQuery,
  validatePassword,
  validateUserRow
};
