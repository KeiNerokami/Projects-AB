const { validateUserRow } = require('../secUnit');
const { normalizeResult, runSafely, validateSql } = require('./common');

function createDriver(config = {}) {
  const mysql = require('mysql2/promise');
  let connection;
  const ready = mysql.createConnection({
    host: config.host,
    port: config.port || 3306,
    user: config.user,
    password: config.password,
    database: config.database,
    charset: 'utf8mb4'
  }).then(async client => {
    connection = client;
    await client.query(`
      CREATE TABLE IF NOT EXISTS \`User\` (
        \`Id\` BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        \`User\` VARCHAR(254) NOT NULL UNIQUE,
        \`hash\` VARCHAR(255) NOT NULL,
        \`privateHash\` VARCHAR(255) NOT NULL,
        \`createdon\` VARCHAR(40) NOT NULL
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
    `);
  });

  async function execute(query, parameters = [], client = null) {
    await ready;
    validateSql('mariadb', query, parameters);
    const [result] = await (client || connection).execute(query, parameters);
    if (Array.isArray(result)) return normalizeResult(result, result.length);
    return normalizeResult([], result.affectedRows, result.insertId || null);
  }

  async function read(query, parameters = [], client = null) {
    await ready;
    validateSql('mariadb', query, parameters);
    const [rows] = await (client || connection).execute(query, parameters);
    return normalizeResult(rows, rows.length);
  }

  return {
    type: 'mariadb',
    async healthCheck() {
      await ready;
      await connection.query('SELECT 1');
      return true;
    },
    async createUser(user, hash, privateHash) {
      return runSafely(async () => {
        await ready;
        const createdon = new Date().toISOString();
        const [result] = await connection.execute(
          'INSERT INTO `User` (`User`, `hash`, `privateHash`, `createdon`) VALUES (?, ?, ?, ?)',
          [user, hash, privateHash, createdon]
        );
        const row = await read(
          'SELECT `Id`, `User`, `hash`, `privateHash`, `createdon` FROM `User` WHERE `Id` = ?',
          [result.insertId]
        );
        return validateUserRow({ ...row.rows[0], Id: Number(row.rows[0].Id) });
      });
    },
    async findByUser(user) {
      const result = await read(
        'SELECT `Id`, `User`, `hash`, `privateHash`, `createdon` FROM `User` WHERE `User` = ? LIMIT 1',
        [user]
      );
      if (!result.rows[0]) return null;
      return validateUserRow({ ...result.rows[0], Id: Number(result.rows[0].Id) });
    },
    query: (query, parameters = []) => runSafely(() => execute(query, parameters)),
    read: (query, parameters = []) => runSafely(() => read(query, parameters)),
    write: (query, parameters = []) => runSafely(() => execute(query, parameters)),
    async transaction(callback) {
      return runSafely(async () => {
        await ready;
        await connection.beginTransaction();
        try {
          const result = await callback({
            query: (sql, params = []) => execute(sql, params, connection),
            read: (sql, params = []) => read(sql, params, connection),
            write: (sql, params = []) => execute(sql, params, connection)
          });
          await connection.commit();
          return result;
        } catch (error) {
          await connection.rollback();
          throw error;
        }
      });
    },
    async close() {
      try {
        await ready;
      } finally {
        if (connection) await connection.end();
      }
    }
  };
}

module.exports = { createDriver };
