const { validateUserRow } = require('../secUnit');
const { normalizeResult, runSafely, validateSql } = require('./common');

function createDriver(config = {}) {
  const sql = require('mssql');
  const pool = new sql.ConnectionPool({
    server: config.host,
    port: config.port || 1433,
    user: config.user,
    password: config.password,
    database: config.database,
    options: { encrypt: config.encrypt !== false, trustServerCertificate: false }
  });
  const ready = pool.connect().then(async () => {
    await pool.request().query(`
      IF OBJECT_ID(N'[User]', N'U') IS NULL
      CREATE TABLE [User] (
        [Id] BIGINT IDENTITY(1,1) PRIMARY KEY,
        [User] NVARCHAR(254) NOT NULL,
        [normalizedUser] AS LOWER([User]) PERSISTED,
        [hash] NVARCHAR(255) NOT NULL,
        [privateHash] NVARCHAR(255) NOT NULL,
        [createdon] NVARCHAR(40) NOT NULL
      )
    `);
    await pool.request().query(`
      IF COL_LENGTH(N'User', N'normalizedUser') IS NULL
        ALTER TABLE [User] ADD [normalizedUser] AS LOWER([User]) PERSISTED;
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'User_normalizedUser_unique')
        CREATE UNIQUE INDEX [User_normalizedUser_unique] ON [User] ([normalizedUser]);
    `);
  });

  function request(client = pool) {
    return new sql.Request(client);
  }
  function bind(statement, parameters, client = pool) {
    validateSql('mssql', statement, parameters);
    const sqlRequest = request(client);
    parameters.forEach((value, index) => sqlRequest.input(`p${index}`, value));
    return { sqlRequest, statement: statement.replace(/\?/g, (_match, offset) => {
      const prior = statement.slice(0, offset);
      return `@p${(prior.match(/\?/g) || []).length}`;
    }) };
  }
  async function execute(statement, parameters = [], client = pool) {
    await ready;
    const prepared = bind(statement, parameters, client);
    const result = await prepared.sqlRequest.query(prepared.statement);
    return normalizeResult(result.recordset || [], result.rowsAffected?.reduce((sum, n) => sum + n, 0) || 0,
      result.recordset?.[0]?.Id ?? null);
  }

  return {
    type: 'mssql',
    async healthCheck() {
      await ready;
      await pool.request().query('SELECT 1');
      return true;
    },
    async createUser(user, hash, privateHash) {
      return runSafely(async () => {
        await ready;
        const prepared = bind(
          'INSERT INTO [User] ([User], [hash], [privateHash], [createdon]) OUTPUT INSERTED.[Id], INSERTED.[User], INSERTED.[hash], INSERTED.[privateHash], INSERTED.[createdon] VALUES (?, ?, ?, ?)',
          [user, hash, privateHash, new Date().toISOString()]
        );
        const result = await prepared.sqlRequest.query(prepared.statement);
        const row = result.recordset[0];
        return validateUserRow({ ...row, Id: Number(row.Id) });
      });
    },
    async findByUser(user) {
      const result = await execute(
        'SELECT TOP 1 [Id], [User], [hash], [privateHash], [createdon] FROM [User] WHERE LOWER([User]) = LOWER(?)',
        [user]
      );
      if (!result.rows[0]) return null;
      return validateUserRow({ ...result.rows[0], Id: Number(result.rows[0].Id) });
    },
    query: (statement, parameters = []) => runSafely(() => execute(statement, parameters)),
    read: (statement, parameters = []) => runSafely(() => execute(statement, parameters)),
    write: (statement, parameters = []) => runSafely(() => execute(statement, parameters)),
    async transaction(callback) {
      await ready;
      const transaction = new sql.Transaction(pool);
      await transaction.begin();
      try {
        const result = await callback({
          query: (statement, params = []) => execute(statement, params, transaction),
          read: (statement, params = []) => execute(statement, params, transaction),
          write: (statement, params = []) => execute(statement, params, transaction)
        });
        await transaction.commit();
        return result;
      } catch (error) {
        await transaction.rollback();
        throw error;
      }
    },
    async close() {
      try {
        await ready;
      } finally {
        await pool.close();
      }
    }
  };
}

module.exports = { createDriver };
