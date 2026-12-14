const crypto = require('node:crypto');
const { createApp } = require('./app');
const { loadConfig } = require('./config');
const { createStateStore } = require('./shared/store');
const { initialState } = require('./shared/model');
const { createServices } = require('./services');

function keyFromEnv(value, length) {
  if (!value) return crypto.randomBytes(length);
  if (/^[0-9a-fA-F]{64}$/.test(value)) return Buffer.from(value, 'hex');
  if (/^[A-Za-z0-9_-]{43,44}$/.test(value)) return Buffer.from(value, 'base64url');
  return Buffer.from(value);
}

async function start({ databaseOptions = {}, config = loadConfig() } = {}) {
  const store = createStateStore({ database: config.database, options: databaseOptions });
  await store.ready;
  if (!(await store.read('pals'))) await store.write('pals', initialState());
  const signingKey = config.signingKey
    ? (config.signingKey?.type === 'private'
      ? config.signingKey
      : crypto.createPrivateKey(config.signingKey))
    : crypto.generateKeyPairSync('ed25519').privateKey;
  const services = createServices({
    store,
    masterKey: keyFromEnv(config.masterKey, 32),
    signingKey,
    now: () => Date.now()
  });
  const app = createApp({ services, hostKey: config.hostKey || '' });
  const server = app;
  await new Promise((resolve, reject) => {
    const onError = error => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(config.port, config.host);
  });
  console.log(`Pals Node listening on ${config.host}:${server.address().port}`);

  let stopping = false;
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    server.close(async () => {
      await store.close();
      process.exit(0);
    });
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  return { app, server, services, store };
}

if (require.main === module) {
  start().catch(error => {
    console.error('Pals Node startup failed:', { name: error.name, code: error.code });
    process.exitCode = 1;
  });
}

module.exports = { createApp, start };
