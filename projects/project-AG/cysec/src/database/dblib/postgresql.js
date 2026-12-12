const { createPostgresDriver } = require('./postgres');

function createDriver(config = {}) {
  const { Pool } = require('pg');
  const pool = new Pool({
    host: config.host,
    port: config.port || 5432,
    user: config.user,
    password: config.password,
    database: config.database,
    ssl: config.ssl ? { rejectUnauthorized: true } : false
  });
  return createPostgresDriver('postgresql', pool);
}

module.exports = { createDriver };
