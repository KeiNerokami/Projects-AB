const { assert } = require('../shared/errors');
const { requireUser } = require('./common');

function createAnalyticsService({ store }) {
  async function state() {
    return store.read('pals');
  }
  async function save(value) {
    await store.write('pals', value);
  }

  async function consent(context) {
    const user = requireUser(context);
    const current = await state();
    return { consented: Boolean(current.analyticsConsent[user.id]?.consented) };
  }

  async function updateConsent(context, input) {
    const user = requireUser(context);
    assert(typeof input.consented === 'boolean', 400, 'invalid_consent', 'A boolean consent value is required.');
    const current = await state();
    current.analyticsConsent[user.id] = {
      consented: input.consented,
      updatedAt: new Date().toISOString()
    };
    await save(current);
    return { consented: input.consented };
  }

  async function record(context, input) {
    const user = requireUser(context);
    const current = await state();
    assert(current.analyticsConsent[user.id]?.consented, 403, 'consent_required', 'Analytics consent is required.');
    assert(typeof input.name === 'string' && input.name.length <= 128,
      400, 'invalid_event', 'An allowlisted event name is required.');
    current.analyticsEvents.push({
      userId: user.id,
      name: input.name,
      properties: input.properties || {},
      createdAt: new Date().toISOString()
    });
    await save(current);
    return { recorded: true };
  }

  async function summary(context) {
    const user = requireUser(context);
    const current = await state();
    assert(current.analyticsConsent[user.id]?.consented, 403, 'consent_required', 'Analytics consent is required.');
    const events = current.analyticsEvents.filter(event => event.userId === user.id);
    return {
      eventCount: events.length,
      lastEventAt: events.at(-1)?.createdAt || null
    };
  }

  return { consent, record, summary, updateConsent };
}

module.exports = { createAnalyticsService };
