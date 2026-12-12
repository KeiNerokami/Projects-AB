const express = require('express');
const { rateLimit } = require('express-rate-limit');
const hasher = require('./security/hash');
const { createPasswordAuth } = require('./security/auth');
const { createRegistrationHandler } = require('./security/register');
const { createMeshDb } = require('./database/meshdb');
const { loadConfig } = require('./config');
const { createAutoRoller } = require('./autoRoller');

function createApp({ db, passwordHasher = hasher, allowedSite = ['localhost', '127.0.0.1'] }) {
  const app = express();
  const requirePassword = createPasswordAuth({ db, hasher: passwordHasher });
  const registerUser = createRegistrationHandler({ db, hasher: passwordHasher });
  const registrationLimiter = rateLimit({
    windowMs: 60_000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many registration attempts. Try again later.' }
  });
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const origin = req.get('origin');
    let allowed = !origin;
    if (origin) {
      try {
        allowed = allowedSite.includes(new URL(origin).hostname);
      } catch {
        allowed = false;
      }
    }
    if (allowed && origin) {
      res.set('Access-Control-Allow-Origin', origin);
      res.vary('Origin');
      res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(allowed ? 204 : 403);
    return next();
  });
  app.use(express.json({ limit: '4kb', strict: true }));

  app.use('/api/auth/login', rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Try again later.' }
  }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ready' });
  });

  app.post('/api/auth/register', registrationLimiter, registerUser);
  app.post('/api/users', registrationLimiter, registerUser);

  app.post('/api/auth/login', requirePassword, (req, res) => {
    res.json({ user: req.authenticatedUser });
  });

  app.use((error, _req, res, _next) => {
    if (error instanceof SyntaxError && Object.hasOwn(error, 'body')) {
      return res.status(400).json({ error: 'Malformed JSON request.' });
    }
    if (error.status === 413) {
      return res.status(413).json({ error: 'Request body is too large.' });
    }
    console.error('Request failed:', { name: error.name, code: error.code });
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

async function start({ databaseOptions = {} } = {}) {
  const config = loadConfig();
  const db = createMeshDb(config.database, databaseOptions);
  await db.ready;
  const roller = createAutoRoller({ meshdb: db });
  roller.start();
  const app = createApp({ db, allowedSite: config.allowedSite });
  const server = app.listen(config.port, config.host, () => {
    console.log(`Cysec API listening on ${server.address().address}:${config.port}`);
  });

  let stopping = false;
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    await roller.stop();
    server.close(async error => {
      if (error) {
        console.error('HTTP server shutdown failed:', { name: error.name, code: error.code });
        process.exitCode = 1;
      }
      try {
        await db.close();
      } catch (closeError) {
        console.error('Database shutdown failed:', { name: closeError.name, code: closeError.code });
        process.exitCode = 1;
      }
      process.exit();
    });
  }

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  return { app, db, server, roller };
}

if (require.main === module) {
  start().catch(error => {
    console.error('Cysec startup failed:', { name: error.name, code: error.code });
    process.exitCode = 1;
  });
}

module.exports = { createApp, start };
