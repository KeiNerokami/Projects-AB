const { createMeshDb } = require('../../../cysec/src/database/meshdb');

const SUPPORTED_SQL_TYPES = new Set(['sqlite', 'mariadb', 'postgresql', 'mssql', 'turso', 'd1', 'neon']);

function createStateStore({ database, options = {} }) {
  if (!database || !SUPPORTED_SQL_TYPES.has(database.type)) {
    throw new Error(`Pals persistence supports SQL database types only: ${[...SUPPORTED_SQL_TYPES].join(', ')}`);
  }
  const meshdb = createMeshDb(database, options);
  const table = database.type === 'mssql' ? '[PalsState]' : '"PalsState"';
  const keyColumn = database.type === 'mssql' ? '[scope]' : '"scope"';
  const valueColumn = database.type === 'mssql' ? '[value]' : '"value"';
  const updatedColumn = database.type === 'mssql' ? '[updatedAt]' : '"updatedAt"';
  const placeholder = database.type === 'postgresql' || database.type === 'neon'
    ? index => `$${index}`
    : () => '?';

  const createTable = database.type === 'mssql'
    ? `IF OBJECT_ID(N'PalsState', N'U') IS NULL
       CREATE TABLE [PalsState] (
         [scope] NVARCHAR(128) NOT NULL PRIMARY KEY,
         [value] NVARCHAR(MAX) NOT NULL,
         [updatedAt] NVARCHAR(40) NOT NULL
       )`
    : `CREATE TABLE IF NOT EXISTS ${table} (
         ${keyColumn} VARCHAR(128) PRIMARY KEY,
         ${valueColumn} TEXT NOT NULL,
         ${updatedColumn} VARCHAR(40) NOT NULL
       )`;

  const ready = meshdb.ready.then(async () => {
    await meshdb.write(createTable);
  });

  async function read(scope) {
    await ready;
    const result = await meshdb.read(
      `SELECT ${valueColumn} AS value FROM ${table} WHERE ${keyColumn} = ${placeholder(1)}`,
      [scope]
    );
    const row = result.rows[0];
    return row ? JSON.parse(row.value) : null;
  }

  async function write(scope, value) {
    await ready;
    const serialized = JSON.stringify(value);
    const timestamp = new Date().toISOString();
    if (database.type === 'postgresql' || database.type === 'neon') {
      await meshdb.write(
        `INSERT INTO ${table} (${keyColumn}, ${valueColumn}, ${updatedColumn})
         VALUES ($1, $2, $3)
         ON CONFLICT (${keyColumn}) DO UPDATE SET ${valueColumn} = EXCLUDED.${valueColumn},
         ${updatedColumn} = EXCLUDED.${updatedColumn}`,
        [scope, serialized, timestamp]
      );
    } else if (database.type === 'mssql') {
      await meshdb.write(
        `MERGE ${table} WITH (HOLDLOCK) AS target
         USING (SELECT ? AS [scope], ? AS [value], ? AS [updatedAt]) AS source
         ON target.[scope] = source.[scope]
         WHEN MATCHED THEN UPDATE SET [value] = source.[value], [updatedAt] = source.[updatedAt]
         WHEN NOT MATCHED THEN INSERT ([scope], [value], [updatedAt])
         VALUES (source.[scope], source.[value], source.[updatedAt]);`,
        [scope, serialized, timestamp]
      );
    } else {
      await meshdb.write(
        `INSERT INTO ${table} (${keyColumn}, ${valueColumn}, ${updatedColumn})
         VALUES (?, ?, ?)
         ON CONFLICT (${keyColumn}) DO UPDATE SET
           ${valueColumn} = excluded.${valueColumn},
           ${updatedColumn} = excluded.${updatedColumn}`,
        [scope, serialized, timestamp]
      );
    }
  }

  let queue = Promise.resolve();
  function update(scope, updater) {
    const operation = queue.then(async () => {
      const value = await read(scope);
      const next = await updater(value);
      await write(scope, next);
      return next;
    });
    queue = operation.catch(() => {});
    return operation;
  }

  return {
    ready,
    read,
    write,
    update,
    close: () => meshdb.close()
  };
}

module.exports = { createStateStore };
