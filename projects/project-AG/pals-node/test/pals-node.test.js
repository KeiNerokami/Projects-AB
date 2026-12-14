const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { createApp } = require('../src/app');
const { routes } = require('../src/routes');
const { createServices } = require('../src/services');
const { createStateStore } = require('../src/shared/store');
const { initialState } = require('../src/shared/model');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pals-node-'));
const database = { type: 'sqlite', dbpath: path.join(tempDir, 'pals.db') };
let store;
let services;
let server;
let baseUrl;
let deliveredCode;

before(async () => {
  store = createStateStore({ database });
  await store.ready;
  await store.write('pals', initialState());
  services = createServices({
    store,
    masterKey: Buffer.alloc(32, 7),
    signingKey: crypto.generateKeyPairSync('ed25519').privateKey,
    delivery: async ({ code }) => {
      deliveredCode = code;
    }
  });
  server = createApp({ services, hostKey: 'test-host-key' }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
  await store.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function request(route, { method = 'GET', body, token } = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return { status: response.status, body: await response.json() };
}

test('route registry covers the module API and every handler exists', () => {
  assert.ok(routes.length >= 100);
  const missing = [];
  for (const [, , action] of routes) {
    if (action === 'health' || action === 'status' || action === 'appUpdates') continue;
    const [moduleName, methodName] = action.split('.');
    if (typeof services[moduleName]?.[methodName] !== 'function') missing.push(action);
  }
  assert.deepEqual(missing, []);
});

test('password login, verification, session, and protected route work', async () => {
  await services.authentication.register({
    email: 'student@example.test',
    password: 'correct horse battery staple',
    role: 'student'
  });
  const challenge = await request('/api/v1/auth/password/login', {
    method: 'POST',
    body: { email: 'student@example.test', password: 'correct horse battery staple' }
  });
  assert.equal(challenge.status, 200);
  assert.equal(challenge.body.codeLength, 6);
  assert.equal(typeof deliveredCode, 'string');

  const verified = await request('/api/v1/verify', {
    method: 'POST',
    body: { pendingId: challenge.body.pendingId, code: deliveredCode }
  });
  assert.equal(verified.status, 200);
  assert.equal(verified.body.user.email, 'student@example.test');

  const session = await request('/api/v1/session', { token: verified.body.token });
  assert.equal(session.status, 200);
  assert.equal(session.body.email, 'student@example.test');
});

test('persistent state survives a store reopen', async () => {
  await store.close();
  const reopened = createStateStore({ database });
  await reopened.ready;
  const persisted = await reopened.read('pals');
  assert.equal(Object.values(persisted.users).some(user => user.email === 'student@example.test'), true);
  await reopened.close();
  store = createStateStore({ database });
  await store.ready;
  services = createServices({
    store,
    masterKey: Buffer.alloc(32, 7),
    signingKey: crypto.generateKeyPairSync('ed25519').privateKey,
    delivery: async ({ code }) => { deliveredCode = code; }
  });
});

test('internal routes require the configured host key', async () => {
  const denied = await request('/internal/v1/me');
  assert.equal(denied.status, 401);
  assert.equal(denied.body.error.code, 'host_untrusted');
});

test('all service modules persist their core behavior', async () => {
  const learner = await services.authentication.register({
    email: 'learner@example.test',
    password: 'learner password',
    role: 'tutee'
  });
  const tutor = await services.authentication.register({
    email: 'tutor@example.test',
    password: 'tutor password',
    role: 'tutor'
  });
  const learnerContext = { user: learner };
  const tutorContext = { user: tutor };

  const request = await services.learning.createRequest(learnerContext, {
    subject: 'Mathematics',
    details: { level: 'beginner' }
  });
  assert.equal(request.status, 'open');
  const recommendation = await services.learning.recommendations(learnerContext, {});
  assert.equal(recommendation.some(item => item.userId === tutor.id), true);

  const event = await services.schedule.create(learnerContext, {
    eventName: 'Study block',
    onDate: '2026-12-15'
  });
  assert.equal(event.active, true);

  const conversation = await services.chat.directConversation(learnerContext, { peerId: tutor.id });
  const message = await services.chat.sendMessage(tutorContext, conversation.id, {
    clientId: 'client-message-1',
    text: 'Hello'
  });
  assert.equal(message.text, 'Hello');

  const resource = await services.resources.create(learnerContext, {
    title: 'Study guide',
    url: 'https://example.test/guide'
  });
  assert.equal(resource.moderation, 'pending');
  const feedback = await services.feedback.create(learnerContext, { text: 'Useful service' });
  const voted = await services.feedback.upvote(tutorContext, feedback.id);
  assert.equal(voted.upvotes[tutor.id], true);

  const ticket = await services.support.create(learnerContext, {
    subject: 'Help',
    message: 'I need assistance'
  });
  assert.equal(ticket.status, 'open');

  await services.analytics.updateConsent(learnerContext, { consented: true });
  await services.analytics.record(learnerContext, { name: 'lesson_viewed' });
  assert.equal((await services.analytics.summary(learnerContext)).eventCount, 1);

  const admin = await services.authentication.register({
    email: 'admin@example.test',
    password: 'admin password',
    role: 'admin'
  });
  const adminContext = { user: admin };
  const algorithms = await services.developer.matchingAlgorithms(adminContext);
  assert.equal(algorithms.active, 'weighted');
  await services.developer.setMatchingAlgorithm(adminContext, { algorithm: 'zpd-gap' });
  assert.equal((await services.developer.matchingAlgorithms(adminContext)).active, 'zpd-gap');

  const account = await services.accounts.me(learnerContext);
  assert.equal(account.email, 'learner@example.test');
});
