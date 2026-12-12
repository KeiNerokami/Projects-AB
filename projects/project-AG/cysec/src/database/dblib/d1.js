const { validateUserRow } = require('../secUnit');
const { normalizeResult, runSafely, unsupported, validateSql } = require('./common');

function createDriver(config = {}, options = {}) {
  const binding = options.binding || globalThis.env?.DB || globalThis.DB;
  if (!binding || typeof binding.prepare !== 'function') {
    throw new Error('D1 requires a Cloudflare D1 runtime binding supplied as options.binding.');
  }
  const ready = binding.prepare(`
    CREATE TABLE IF NOT EXISTS "User" (
      "Id" INTEGER PRIMARY KEY AUTOINCREMENT,
      "User" TEXT NOT NULL COLLATE NOCASE UNIQUE,
      "hash" TEXT NOT NULL,
      "privateHash" TEXT NOT NULL,
      "createdon" TEXT NOT NULL
    )
  `).run();

  async function read(query, parameters = []) {
    await ready;
    validateSql('d1', query, parameters);
    const result = await binding.prepare(query).bind(...parameters).all();
    return normalizeResult(result.results || [], result.results?.length || 0);
  }
  async function write(query, parameters = []) {
    await ready;
    validateSql('d1', query, parameters);
    const result = await binding.prepare(query).bind(...parameters).run();
    return normalizeResult([], result.meta?.changes || 0, result.meta?.last_row_id || null);
  }

  return {
    type: 'd1',
    async healthCheck() {
      await ready;
      const result = await binding.prepare('SELECT 1 AS health').first();
      return result?.health === 1;
    },
    async createUser(user, hash, privateHash) {
      return runSafely(async () => {
        await write(
          'INSERT INTO "User" ("User", "hash", "privateHash", "createdon") VALUES (?, ?, ?, ?)',
          [user, hash, privateHash, new Date().toISOString()]
        );
        const result = await read(
          'SELECT "Id", "User", "hash", "privateHash", "createdon" FROM "User" WHERE "User" = ? LIMIT 1',
          [user]
        );
        return validateUserRow({ ...result.rows[0], Id: Number(result.rows[0].Id) });
      });
    },
    async findByUser(user) {
      const result = await read(
        'SELECT "Id", "User", "hash", "privateHash", "createdon" FROM "User" WHERE "User" = ? LIMIT 1',
        [user]
      );
      return result.rows[0] ? validateUserRow({ ...result.rows[0], Id: Number(result.rows[0].Id) }) : null;
    },
    query: async (query, parameters = []) => runSafely(async () => {
      await ready;
      validateSql('d1', query, parameters);
      const result = await binding.prepare(query).bind(...parameters).all();
      return normalizeResult(result.results || [], result.meta?.changes || result.results?.length || 0,
        result.meta?.last_row_id || null);
    }),
    read: (query, parameters = []) => runSafely(() => read(query, parameters)),
    write: (query, parameters = []) => runSafely(() => write(query, parameters)),
    async transaction(operations) {
      await ready;
      if (!Array.isArray(operations)) return unsupported('callback transaction', 'd1');
      const statements = operations.map(({ query, parameters = [] }) => {
        validateSql('d1', query, parameters);
        return binding.prepare(query).bind(...parameters);
      });
      const results = await binding.batch(statements);
      return results.map(result => normalizeResult(
        result.results || [],
        result.meta?.changes || result.results?.length || 0,
        result.meta?.last_row_id || null
      ));
    },
    async close() {}
  };
}

module.exports = { createDriver };
