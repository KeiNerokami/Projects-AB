const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { DatabaseIntegrityError, validateUserRow } = require('../secUnit');
const { normalizeResult, runSafely, validateSql } = require('./common');

const PROJECT_ROOT = path.resolve(__dirname, '../../..');
const DEFAULT_DATABASE_PATH = path.resolve(__dirname, '..', 'db', 'sec.db');
const CONFIGURED_DEFAULT_DATABASE_PATH = path.join(PROJECT_ROOT, 'data', 'cysec.db');

function createDriver(config = {}) {
  const databasePath = path.resolve(PROJECT_ROOT, config.dbpath || DEFAULT_DATABASE_PATH);
  const directory = path.dirname(databasePath);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  if ([DEFAULT_DATABASE_PATH, CONFIGURED_DEFAULT_DATABASE_PATH].includes(databasePath)) {
    fs.chmodSync(directory, 0o700);
  }

  const database = new Database(databasePath);
  try {
    fs.chmodSync(databasePath, 0o600);
  } catch (error) {
    database.close();
    throw error;
  }

  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  if (database.pragma('quick_check', { simple: true }) !== 'ok') {
    database.close();
    throw new DatabaseIntegrityError('SQLite integrity check failed.');
  }

  database.exec(`
    CREATE TABLE IF NOT EXISTS "User" (
      "Id" INTEGER PRIMARY KEY,
      "User" TEXT NOT NULL COLLATE NOCASE UNIQUE,
      "hash" TEXT NOT NULL CHECK ("hash" LIKE '$argon2id$%'),
      "privateHash" TEXT NOT NULL CHECK ("privateHash" LIKE '$argon2id$%'),
      "createdon" TEXT NOT NULL
    )
  `);
  const tableColumns = database.prepare('PRAGMA table_info("User")').all();
  if (tableColumns.length && !tableColumns.some(column => column.name === 'privateHash')) {
    database.close();
    throw new DatabaseIntegrityError(
      'SQLite User table is missing privateHash. Recreate or migrate the account table.'
    );
  }
  const findByUser = database.prepare(
    'SELECT "Id", "User", "hash", "privateHash", "createdon" FROM "User" WHERE "User" = ?'
  );
  const findById = database.prepare(
    'SELECT "Id", "User", "hash", "privateHash", "createdon" FROM "User" WHERE "Id" = ?'
  );
  const insertUser = database.prepare(
    'INSERT INTO "User" ("User", "hash", "privateHash", "createdon") VALUES (?, ?, ?, ?)'
  );

  return {
    type: 'sqlite',
    createUser(user, hash, privateHash) {
      const createdon = new Date().toISOString();
      const result = insertUser.run(user, hash, privateHash, createdon);
      return validateUserRow(findById.get(Number(result.lastInsertRowid)));
    },
    findByUser(user) {
      return runSafely(() => {
        const row = findByUser.get(user);
        return row ? validateUserRow(row) : null;
      });
    },
    query(query, parameters = []) {
      return runSafely(() => {
        validateSql('sqlite', query, parameters);
        const statement = database.prepare(query);
        if (statement.reader) {
          const rows = statement.all(...parameters);
          return normalizeResult(rows, rows.length);
        }
        const result = statement.run(...parameters);
        return normalizeResult([], result.changes, result.lastInsertRowid);
      });
    },
    read(query, parameters = []) {
      return runSafely(() => {
        validateSql('sqlite', query, parameters);
        const rows = database.prepare(query).all(...parameters);
        return normalizeResult(rows, rows.length);
      });
    },
    write(query, parameters = []) {
      return runSafely(() => {
        validateSql('sqlite', query, parameters);
        const result = database.prepare(query).run(...parameters);
        return normalizeResult([], result.changes, result.lastInsertRowid);
      });
    },
    transaction(callback) {
      return runSafely(() => database.transaction(() => {
        const result = callback({
          query: (query, parameters = []) => {
            validateSql('sqlite', query, parameters);
            const statement = database.prepare(query);
            if (statement.reader) {
              const rows = statement.all(...parameters);
              return normalizeResult(rows, rows.length);
            }
            const writeResult = statement.run(...parameters);
            return normalizeResult([], writeResult.changes, writeResult.lastInsertRowid);
          },
          read: (query, parameters = []) => {
            validateSql('sqlite', query, parameters);
            const rows = database.prepare(query).all(...parameters);
            return normalizeResult(rows, rows.length);
          },
          write: (query, parameters = []) => {
            validateSql('sqlite', query, parameters);
            const writeResult = database.prepare(query).run(...parameters);
            return normalizeResult([], writeResult.changes, writeResult.lastInsertRowid);
          }
        });
        if (result && typeof result.then === 'function') {
          throw new Error('SQLite transactions require a synchronous callback.');
        }
        return result;
      })());
    },
    healthCheck() {
      return database.pragma('quick_check', { simple: true }) === 'ok';
    },
    close() {
      database.close();
    }
  };
}

module.exports = { createDriver, DEFAULT_DATABASE_PATH };
