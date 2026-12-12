const { createPostgresDriver } = require('./postgres');

function createDriver(config = {}) {
  if (!config.connectionString) throw new Error('Neon connectionString is required.');
  const { Pool } = require('@neondatabase/serverless');
  const pool = new Pool({ connectionString: config.connectionString });
  return createPostgresDriver('neon', pool);
}

module.exports = { createDriver };
