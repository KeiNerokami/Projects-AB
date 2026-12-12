const { validateUserRow } = require('../secUnit');
const { normalizeResult, runSafely, validateSql } = require('./common');

function createPostgresDriver(type, pool) {
  let ready;
  async function execute(query, parameters = [], client = pool) {
    await ready;
    validateSql(type, query, parameters);
    const result = await client.query(query, parameters);
    return normalizeResult(result.rows || [], result.rowCount, result.rows?.[0]?.Id ?? null);
  }

  async function initialize() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "User" (
        "Id" BIGSERIAL PRIMARY KEY,
        "User" VARCHAR(254) NOT NULL,
        "hash" VARCHAR(255) NOT NULL,
        "privateHash" VARCHAR(255) NOT NULL,
        "createdon" VARCHAR(40) NOT NULL
      )
    `);
    await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS "User_user_lower_unique" ON "User" (LOWER("User"))');
  }
  ready = initialize();

  return {
    type,
    async healthCheck() {
      await ready;
      await pool.query('SELECT 1');
      return true;
    },
    async createUser(user, hash, privateHash) {
      return runSafely(async () => {
        await ready;
        const result = await pool.query(
          'INSERT INTO "User" ("User", "hash", "privateHash", "createdon") VALUES ($1, $2, $3, $4) RETURNING "Id", "User", "hash", "privateHash", "createdon"',
          [user, hash, privateHash, new Date().toISOString()]
        );
        const row = result.rows[0];
        return validateUserRow({ ...row, Id: Number(row.Id) });
      });
    },
    async findByUser(user) {
      const result = await execute(
        'SELECT "Id", "User", "hash", "privateHash", "createdon" FROM "User" WHERE LOWER("User") = LOWER($1) LIMIT 1',
        [user]
      );
      if (!result.rows[0]) return null;
      return validateUserRow({ ...result.rows[0], Id: Number(result.rows[0].Id) });
    },
    query: (query, parameters = []) => runSafely(() => execute(query, parameters)),
    read: (query, parameters = []) => runSafely(() => execute(query, parameters)),
    write: (query, parameters = []) => runSafely(() => execute(query, parameters)),
    async transaction(callback) {
      await ready;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await callback({
          query: (sql, params = []) => execute(sql, params, client),
          read: (sql, params = []) => execute(sql, params, client),
          write: (sql, params = []) => execute(sql, params, client)
        });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    async close() {
      try {
        await ready;
      } finally {
        await pool.end();
      }
    }
  };
}

module.exports = { createPostgresDriver };
