const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');
const { loadConfig } = require('../src/config');
const { createAutoRoller } = require('../src/autoRoller');
const { createMeshDb } = require('../src/database/meshdb');
const {
  inspectDatabaseInput,
  validateBoundQuery
} = require('../src/database/secUnit');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cysec-config-'));

after(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('configuration inherits missing values from config.example.yaml', () => {
  const configPath = path.join(tempDir, 'partial.yaml');
  fs.writeFileSync(configPath, [
    'database:',
    '  type: postgresql',
    '  postgresql:',
    '    host: db.example.test',
    ''
  ].join('\n'));

  const config = loadConfig({ configPath });
  assert.equal(config.port, 65532);
  assert.equal(config.host, 'localhost');
  assert.deepEqual(config.allowedSite, ['localhost', '127.0.0.1']);
  assert.equal(config.database.type, 'postgresql');
  assert.equal(config.database.postgresql.host, 'db.example.test');
  assert.equal(config.database.postgresql.port, 5432);
});

test('database-aware input checks return the normalized finding context', () => {
  const sqlFinding = inspectDatabaseInput("x' OR '1'='1", 'mssql', 'user');
  const mongoFinding = inspectDatabaseInput('$where', 'mongo', 'user');
  const redisFinding = inspectDatabaseInput('value\nFLUSHALL', 'redis', 'arguments[0]');

  for (const [result, databaseType] of [
    [sqlFinding, 'mssql'],
    [mongoFinding, 'mongo'],
    [redisFinding, 'redis']
  ]) {
    assert.equal(result.length, 1);
    assert.deepEqual(Object.keys(result[0]).sort(),
      ['code', 'databaseType', 'field', 'message', 'severity']);
    assert.equal(result[0].databaseType, databaseType);
    assert.equal(result[0].severity, 'error');
  }
});

test('query validation requires provider-appropriate parameter placeholders', () => {
  assert.equal(validateBoundQuery({
    databaseType: 'postgresql',
    query: 'SELECT $1',
    parameters: ['value']
  }).databaseType, 'postgresql');
  assert.throws(() => validateBoundQuery({
    databaseType: 'neon',
    query: 'SELECT ?',
    parameters: ['value']
  }), /placeholders/);
  assert.throws(() => validateBoundQuery({
    databaseType: 'supab',
    query: 'SELECT * FROM "User"',
    parameters: []
  }), /structured operation/);
});

test('managed meshdb starts and switches only after the configured SQLite driver is ready', async () => {
  const firstPath = path.join(tempDir, 'first.db');
  const nextPath = path.join(tempDir, 'next.db');
  const db = createMeshDb({ type: 'sqlite', dbpath: firstPath });
  await db.ready;
  assert.equal(Object.keys(require.cache).some(modulePath =>
    /node_modules\/(?:mysql2|pg|mssql|redis|mongodb|@libsql\/client|@neondatabase\/serverless|@supabase\/supabase-js)\//.test(modulePath)
  ), false);
  assert.equal(db.currentType, 'sqlite');
  assert.equal((await db.createUser(
    'switch_user',
    '$argon2id$v=19$m=65536,t=3,p=1$test$test',
    '$argon2id$v=19$m=65536,t=3,p=1$private$private'
  )).User, 'switch_user');
  await assert.rejects(
    db.createUser(
      'SWITCH_USER',
      '$argon2id$v=19$m=65536,t=3,p=1$test$test',
      '$argon2id$v=19$m=65536,t=3,p=1$private$private'
    ),
    error => error.code === 'USER_EXISTS'
  );

  await db.switchTo({ type: 'sqlite', dbpath: nextPath });
  assert.equal(await db.findByUser('switch_user'), null);
  assert.equal(db.currentType, 'sqlite');
  await db.close();
});

test('autoRoller leaves the active driver untouched after a failed candidate transition', async () => {
  let switchAttempts = 0;
  let reportedFailures = 0;
  const activeConfig = { type: 'sqlite' };
  const meshdb = {
    configFingerprint: JSON.stringify(activeConfig),
    async switchTo() {
      switchAttempts += 1;
      throw new Error('test transition failure');
    }
  };
  const roller = createAutoRoller({
    meshdb,
    configLoader: async () => ({ database: { type: 'mariadb' } }),
    onError: () => { reportedFailures += 1; }
  });

  await roller.checkForChanges();
  await roller.stop();
  await roller.checkForChanges();
  await roller.stop();

  assert.equal(meshdb.configFingerprint, JSON.stringify(activeConfig));
  assert.equal(switchAttempts, 1);
  assert.equal(reportedFailures, 1);
});
