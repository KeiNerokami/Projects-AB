const { assert } = require('../shared/errors');
const { randomId } = require('../shared/crypto');
const { requireRole, requireUser, pagination } = require('./common');

function createAccountsService({ store }) {
  async function state() {
    return store.read('pals');
  }
  async function save(value) {
    await store.write('pals', value);
  }

  async function me(context) {
    return requireUser(context);
  }

  async function provision(_context, input) {
    assert(input.email, 400, 'invalid_email', 'An email is required.');
    const current = await state();
    const existing = Object.values(current.users).find(user =>
      user.email.toLowerCase() === input.email.toLowerCase());
    if (existing) return existing;
    const user = {
      id: randomId('user'),
      email: input.email.toLowerCase(),
      role: input.role || 'student',
      status: 'active',
      profile: {},
      twoFactorEnabled: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    current.users[user.id] = user;
    await save(current);
    return user;
  }

  async function updateMe(context, input) {
    const user = requireUser(context);
    const current = await state();
    const record = current.users[user.id];
    assert(record, 404, 'account_not_found', 'The account was not found.');
    const allowed = ['name', 'firstName', 'lastName', 'grade', 'section', 'bio', 'subjectPreferences'];
    for (const key of allowed) {
      if (Object.hasOwn(input, key)) record.profile[key] = input[key];
    }
    record.updatedAt = new Date().toISOString();
    await save(current);
    return { ...user, profile: record.profile };
  }

  async function listUsers(context, query) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const { page, limit, offset } = pagination(query);
    const users = Object.values(current.users)
      .map(user => ({ id: user.id, email: user.email, role: user.role, status: user.status }))
      .slice(offset, offset + limit);
    return { page, limit, items: users, total: Object.keys(current.users).length };
  }

  async function updateUser(context, id, input) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const user = current.users[id];
    assert(user, 404, 'account_not_found', 'The account was not found.');
    if (input.status) user.status = input.status;
    if (input.role && !['admin', 'developer'].includes(input.role)) user.role = input.role;
    user.updatedAt = new Date().toISOString();
    current.audits.push({
      action: 'user_updated',
      actorId: context.user.id,
      targetId: id,
      createdAt: new Date().toISOString()
    });
    await save(current);
    return { id: user.id, email: user.email, role: user.role, status: user.status };
  }

  async function listPages(context, query) {
    requireUser(context);
    const current = await state();
    const pages = Object.values(current.developer.pages || {});
    const visible = pages.filter(page => page.enabled &&
      (context.user.role === 'admin' || context.user.role === 'developer' ||
        page.roles.includes(context.user.role)));
    const { page, limit, offset } = pagination(query);
    return { page, limit, items: visible.slice(offset, offset + limit), total: visible.length };
  }

  async function updatePage(context, id, input) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const page = current.developer.pages?.[id];
    assert(page, 404, 'page_not_found', 'The page was not found.');
    for (const key of ['title', 'enabled', 'roles']) {
      if (Object.hasOwn(input, key)) page[key] = input[key];
    }
    await save(current);
    return page;
  }

  return { listPages, listUsers, me, provision, updateMe, updatePage, updateUser };
}

module.exports = { createAccountsService };
