const { assert } = require('../shared/errors');

function requireUser(context) {
  assert(context.user, 401, 'unauthorized', 'Authentication is required.');
  return context.user;
}

function requireRole(context, roles) {
  const user = requireUser(context);
  assert(roles.includes(user.role), 403, 'forbidden', 'This operation is not permitted.');
  return user;
}

function getCollection(state, name) {
  if (!state[name]) state[name] = {};
  return state[name];
}

function findById(collection, id) {
  return collection[id] || null;
}

function updateRecord(record, values) {
  Object.assign(record, values, { updatedAt: new Date().toISOString() });
  return record;
}

function pagination(query = {}) {
  const page = Math.max(1, Number.parseInt(query.page || '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit || '25', 10) || 25));
  return { page, limit, offset: (page - 1) * limit };
}

module.exports = {
  findById,
  getCollection,
  pagination,
  requireRole,
  requireUser,
  updateRecord
};
