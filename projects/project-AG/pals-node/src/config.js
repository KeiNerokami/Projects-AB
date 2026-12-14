const path = require('node:path');

function loadConfig() {
  const databaseType = process.env.PALS_DATABASE_TYPE || 'sqlite';
  const database = {
    type: databaseType
  };
  if (databaseType === 'sqlite') {
    database.dbpath = process.env.PALS_DATABASE_PATH ||
      path.resolve(__dirname, '..', 'data', 'pals-node.db');
  } else if (databaseType === 'mariadb') {
    Object.assign(database, {
      host: process.env.PALS_DB_HOST || '127.0.0.1',
      port: Number(process.env.PALS_DB_PORT || 3306),
      user: process.env.PALS_DB_USER,
      password: process.env.PALS_DB_PASSWORD,
      database: process.env.PALS_DB_NAME
    });
  } else if (databaseType === 'postgresql' || databaseType === 'neon') {
    Object.assign(database, {
      host: process.env.PALS_DB_HOST,
      port: Number(process.env.PALS_DB_PORT || 5432),
      user: process.env.PALS_DB_USER,
      password: process.env.PALS_DB_PASSWORD,
      database: process.env.PALS_DB_NAME,
      ssl: process.env.PALS_DB_SSL === 'true',
      connectionString: process.env.PALS_DB_CONNECTION_STRING
    });
  } else if (databaseType === 'mssql') {
    Object.assign(database, {
      host: process.env.PALS_DB_HOST,
      port: Number(process.env.PALS_DB_PORT || 1433),
      user: process.env.PALS_DB_USER,
      password: process.env.PALS_DB_PASSWORD,
      database: process.env.PALS_DB_NAME,
      encrypt: process.env.PALS_DB_ENCRYPT !== 'false'
    });
  } else if (databaseType === 'turso') {
    Object.assign(database, {
      url: process.env.PALS_DB_URL,
      authToken: process.env.PALS_DB_AUTH_TOKEN
    });
  } else if (databaseType === 'd1') {
    database.binding = process.env.PALS_D1_BINDING;
  } else {
    throw new Error(`Unsupported Pals database type: ${databaseType}`);
  }
  return {
    host: process.env.PALS_HOST || '127.0.0.1',
    port: Number(process.env.PALS_PORT || 8432),
    hostKey: process.env.PALS_HOST_KEY,
    masterKey: process.env.PALS_MASTER_KEY,
    signingKey: process.env.PALS_SIGNING_KEY,
    database
  };
}

module.exports = { loadConfig };
