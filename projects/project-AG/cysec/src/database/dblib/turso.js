const { validateUserRow } = require('../secUnit');
const { normalizeResult, runSafely, validateSql } = require('./common');

function createDriver(config = {}) {
  if (!config.url) throw new Error('Turso url is required.');
  const { createClient } = require('@libsql/client');
  const client = createClient({ url: config.url, authToken: config.authToken || undefined });
  const ready = client.execute(`
    CREATE TABLE IF NOT EXISTS "User" (
      "Id" INTEGER PRIMARY KEY AUTOINCREMENT,
      "User" TEXT NOT NULL COLLATE NOCASE UNIQUE,
      "hash" TEXT NOT NULL,
      "privateHash" TEXT NOT NULL,
      "createdon" TEXT NOT NULL
    )
  `);

  async function execute(query, parameters = []) {
    await ready;
    validateSql('turso', query, parameters);
    const result = await client.execute({ sql: query, args: parameters });
    return normalizeResult(result.rows, result.rowsAffected, result.lastInsertRowid);
  }

  return {
    type: 'turso',
    async healthCheck() {
      await ready;
      await client.execute('SELECT 1');
      return true;
    },
    async createUser(user, hash, privateHash) {
      return runSafely(async () => {
        await execute(
          'INSERT INTO "User" ("User", "hash", "privateHash", "createdon") VALUES (?, ?, ?, ?)',
          [user, hash, privateHash, new Date().toISOString()]
        );
        const result = await execute(
          'SELECT "Id", "User", "hash", "privateHash", "createdon" FROM "User" WHERE "Id" = last_insert_rowid()'
        );
        return validateUserRow({ ...result.rows[0], Id: Number(result.rows[0].Id) });
      });
    },
    async findByUser(user) {
      const result = await execute(
        'SELECT "Id", "User", "hash", "privateHash", "createdon" FROM "User" WHERE "User" = ? LIMIT 1',
        [user]
      );
      return result.rows[0] ? validateUserRow({ ...result.rows[0], Id: Number(result.rows[0].Id) }) : null;
    },
    query: (query, parameters = []) => runSafely(() => execute(query, parameters)),
    read: (query, parameters = []) => runSafely(() => execute(query, parameters)),
    write: (query, parameters = []) => runSafely(() => execute(query, parameters)),
    async transaction(callback) {
      await ready;
      const transaction = await client.transaction('write');
      try {
        const executeTransaction = async (query, parameters = []) => {
          validateSql('turso', query, parameters);
          const result = await transaction.execute({ sql: query, args: parameters });
          return normalizeResult(result.rows, result.rowsAffected, result.lastInsertRowid);
        };
        const result = await callback({
          query: executeTransaction,
          read: executeTransaction,
          write: executeTransaction
        });
        await transaction.commit();
        return result;
      } catch (error) {
        await transaction.rollback();
        throw error;
      }
    },
    async close() {
      await client.close();
    }
  };
}

module.exports = { createDriver };
