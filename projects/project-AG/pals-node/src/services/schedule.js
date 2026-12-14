const { assert } = require('../shared/errors');
const { createRecord } = require('../shared/model');
const { requireRole, requireUser } = require('./common');

function createScheduleService({ store }) {
  async function state() {
    return store.read('pals');
  }
  async function save(value) {
    await store.write('pals', value);
  }

  async function list(context, query) {
    requireUser(context);
    const current = await state();
    return Object.values(current.schedule).filter(event =>
      event.active &&
      (!query.from || event.onDate >= query.from) &&
      (!query.to || event.onDate <= query.to));
  }

  async function create(context, input) {
    requireUser(context);
    assert(input.eventName && input.onDate, 400, 'invalid_event', 'An event name and date are required.');
    const current = await state();
    const event = createRecord('event', {
      ownerId: context.user.id,
      eventName: input.eventName,
      description: input.description || '',
      onDate: input.onDate,
      afterDate: input.afterDate || null,
      active: input.isActive !== false
    });
    current.schedule[event.id] = event;
    await save(current);
    return event;
  }

  async function update(context, id, input) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const event = current.schedule[id];
    assert(event, 404, 'event_not_found', 'The schedule event was not found.');
    for (const key of ['eventName', 'description', 'onDate', 'afterDate', 'isActive']) {
      if (Object.hasOwn(input, key)) event[key === 'isActive' ? 'active' : key] = input[key];
    }
    event.updatedAt = new Date().toISOString();
    await save(current);
    return event;
  }

  async function remove(context, id) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const event = current.schedule[id];
    assert(event, 404, 'event_not_found', 'The schedule event was not found.');
    event.active = false;
    event.updatedAt = new Date().toISOString();
    await save(current);
    return { deactivated: true };
  }

  return { create, list, remove, update };
}

module.exports = { createScheduleService };
