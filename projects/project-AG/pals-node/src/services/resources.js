const { assert } = require('../shared/errors');
const { createRecord } = require('../shared/model');
const { requireRole, requireUser } = require('./common');

function createResourcesService({ store }) {
  async function state() {
    return store.read('pals');
  }
  async function save(value) {
    await store.write('pals', value);
  }

  async function list(context) {
    requireUser(context);
    const current = await state();
    return Object.values(current.resources).filter(resource =>
      resource.status === 'active' && resource.moderation === 'approved');
  }

  async function create(context, input) {
    const user = requireUser(context);
    assert(input.title && input.url, 400, 'invalid_resource', 'A title and URL are required.');
    const current = await state();
    const resource = createRecord('resource', {
      ownerId: user.id,
      title: input.title,
      url: input.url,
      data: input.data || null,
      contentType: input.contentType || null,
      status: 'active',
      moderation: 'pending'
    });
    current.resources[resource.id] = resource;
    await save(current);
    return resource;
  }

  async function update(context, id, input) {
    const user = requireUser(context);
    const current = await state();
    const resource = current.resources[id];
    assert(resource && resource.ownerId === user.id, 404, 'resource_not_found', 'The resource was not found.');
    for (const key of ['title', 'url']) if (Object.hasOwn(input, key)) resource[key] = input[key];
    resource.moderation = 'pending';
    resource.updatedAt = new Date().toISOString();
    await save(current);
    return resource;
  }

  async function updateStatus(context, id, input) {
    const user = requireUser(context);
    const current = await state();
    const resource = current.resources[id];
    assert(resource && resource.ownerId === user.id, 404, 'resource_not_found', 'The resource was not found.');
    assert(['active', 'archived'].includes(input.status), 400, 'invalid_status', 'The status is invalid.');
    resource.status = input.status;
    await save(current);
    return resource;
  }

  async function remove(context, id, input) {
    const user = requireUser(context);
    const current = await state();
    const resource = current.resources[id];
    assert(resource && resource.ownerId === user.id, 404, 'resource_not_found', 'The resource was not found.');
    assert(input.confirmationName === resource.title, 400, 'confirmation_mismatch', 'The resource title must match.');
    delete current.resources[id];
    await save(current);
    return { deleted: true };
  }

  async function moderate(context, id, input) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const resource = current.resources[id];
    assert(resource, 404, 'resource_not_found', 'The resource was not found.');
    assert(['approved', 'flagged', 'removed'].includes(input.moderation),
      400, 'invalid_moderation', 'The moderation status is invalid.');
    resource.moderation = input.moderation;
    resource.updatedAt = new Date().toISOString();
    await save(current);
    return resource;
  }

  async function upload(context, input) {
    assert(input.fileName && input.data, 400, 'invalid_upload', 'A file name and data are required.');
    return create(context, {
      title: input.fileName,
      url: `stored://${input.fileName}`,
      data: input.data,
      contentType: input.contentType
    });
  }

  async function file(context, id) {
    const user = requireUser(context);
    const current = await state();
    const resource = current.resources[id];
    assert(resource && (resource.ownerId === user.id ||
      (resource.status === 'active' && resource.moderation === 'approved')),
      404, 'resource_not_found', 'The resource was not found.');
    return resource;
  }

  return { create, file, list, moderate, remove, update, updateStatus, upload };
}

module.exports = { createResourcesService };
