const { assert } = require('../shared/errors');
const { randomId } = require('../shared/crypto');
const { requireRole, requireUser } = require('./common');

function createDeveloperService({ store }) {
  async function state() {
    return store.read('pals');
  }

  async function resources(context) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    return Object.values(current.resources);
  }

  async function chatMute(context, id, input) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const user = current.users[id];
    assert(user, 404, 'account_not_found', 'The account was not found.');
    user.chatMutedUntil = new Date(Date.now() + (input.durationMs || 24 * 60 * 60_000)).toISOString();
    await save(current);
    return { mutedUntil: user.chatMutedUntil };
  }

  async function chatMuteRemove(context, id) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const user = current.users[id];
    assert(user, 404, 'account_not_found', 'The account was not found.');
    delete user.chatMutedUntil;
    await save(current);
    return { removed: true };
  }
  async function save(value) {
    await store.write('pals', value);
  }

  async function profile(context) {
    return requireUser(context);
  }

  async function users(context, query) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const term = String(query.query || '').toLowerCase();
    return Object.values(current.users).filter(user =>
      !term || user.email.includes(term) || user.profile.name?.toLowerCase().includes(term));
  }

  async function userProfile(context, id) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const user = current.users[id];
    assert(user, 404, 'account_not_found', 'The account was not found.');
    return user;
  }

  async function updateRoles(context, id, input) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const user = current.users[id];
    assert(user, 404, 'account_not_found', 'The account was not found.');
    assert(['tutor', 'tutee', 'hybrid'].includes(input.role), 400, 'invalid_role', 'The role is invalid.');
    user.role = input.role;
    await save(current);
    return { id, role: input.role };
  }

  async function updateStatus(context, id, input) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const user = current.users[id];
    assert(user, 404, 'account_not_found', 'The account was not found.');
    assert(['active', 'suspended', 'disabled'].includes(input.status),
      400, 'invalid_status', 'The status is invalid.');
    user.status = input.status;
    await save(current);
    return { id, status: input.status };
  }

  async function managementProfile(context, id) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const user = current.users[id];
    assert(user, 404, 'account_not_found', 'The account was not found.');
    return {
      user,
      learningRequests: Object.values(current.learningRequests).filter(request => request.userId === id),
      audits: current.audits.filter(audit => audit.targetId === id)
    };
  }

  async function email(context, id, input) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    assert(current.users[id], 404, 'account_not_found', 'The account was not found.');
    assert(input.text, 400, 'invalid_message', 'Message text is required.');
    return { queued: true };
  }

  async function deletionChallenge(context, id) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    assert(current.users[id], 404, 'account_not_found', 'The account was not found.');
    const challenge = randomId('deletion');
    current.pending[`deletion:${challenge}`] = {
      targetId: id,
      actorId: context.user.id,
      expiresAt: new Date(Date.now() + 2 * 60_000).toISOString(),
      readyAt: new Date(Date.now() + 10_000).toISOString()
    };
    await save(current);
    return { challenge, expiresInSeconds: 120 };
  }

  async function deletionConfirm(context, id, input) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const pending = current.pending[`deletion:${input.challenge}`];
    assert(pending && pending.targetId === id && pending.actorId === context.user.id,
      404, 'challenge_not_found', 'The deletion challenge was not found.');
    assert(Date.parse(pending.readyAt) <= Date.now(), 409, 'challenge_not_ready', 'The challenge is not ready.');
    assert(Date.parse(pending.expiresAt) > Date.now(), 410, 'challenge_expired', 'The challenge expired.');
    current.users[id].status = 'disabled';
    delete current.pending[`deletion:${input.challenge}`];
    await save(current);
    return { disabled: true };
  }

  async function deletionCancel(context, id, input) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const pending = current.pending[`deletion:${input.challenge}`];
    assert(pending && pending.targetId === id && pending.actorId === context.user.id,
      404, 'challenge_not_found', 'The deletion challenge was not found.');
    delete current.pending[`deletion:${input.challenge}`];
    await save(current);
    return { cancelled: true };
  }

  async function restore(context, id) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const user = current.users[id];
    assert(user, 404, 'account_not_found', 'The account was not found.');
    user.status = 'active';
    await save(current);
    return { restored: true };
  }

  async function reports(context) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    return current.reports || [];
  }

  async function createReport(context, input) {
    requireUser(context);
    assert(input.subjectId && input.reason, 400, 'invalid_report', 'A subject and reason are required.');
    const current = await state();
    const report = {
      id: randomId('report'),
      reporterId: context.user.id,
      subjectId: input.subjectId,
      messageId: input.messageId || null,
      reason: input.reason,
      status: 'open',
      createdAt: new Date().toISOString()
    };
    current.reports.push(report);
    await save(current);
    return report;
  }

  async function checkReport(context, id) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const report = (current.reports || []).find(item => item.id === id);
    assert(report, 404, 'report_not_found', 'The report was not found.');
    report.status = 'reviewed';
    await save(current);
    return report;
  }

  async function matchingAlgorithms(context) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    return {
      active: current.developer.matchingAlgorithm,
      available: ['weighted', 'strict-weighted', 'zpd-gap', 'unranked']
    };
  }

  async function setMatchingAlgorithm(context, input) {
    requireRole(context, ['admin', 'developer']);
    const allowed = ['weighted', 'strict-weighted', 'zpd-gap', 'unranked'];
    assert(allowed.includes(input.algorithm), 400, 'invalid_algorithm', 'The algorithm is invalid.');
    const current = await state();
    current.developer.matchingAlgorithm = input.algorithm;
    await save(current);
    return { active: input.algorithm };
  }

  async function announcements(context) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    return current.developer.announcements;
  }

  async function publishAnnouncement(context, input) {
    requireRole(context, ['admin', 'developer']);
    assert(input.text, 400, 'invalid_announcement', 'Announcement text is required.');
    const current = await state();
    current.developer.announcements.push({
      id: `announcement_${Date.now()}`,
      text: input.text,
      published: true,
      createdAt: new Date().toISOString()
    });
    await save(current);
    return current.developer.announcements.at(-1);
  }

  async function database(context) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    return {
      tables: ['users', 'sessions', 'learningRequests', 'learningSessions', 'schedule',
        'conversations', 'messages', 'resources', 'feedback', 'supportTickets',
        'analyticsConsent', 'analyticsEvents'],
      counts: {
        users: Object.keys(current.users).length,
        sessions: Object.keys(current.sessions).length,
        learningRequests: Object.keys(current.learningRequests).length,
        learningSessions: Object.keys(current.learningSessions).length,
        schedule: Object.keys(current.schedule).length,
        conversations: Object.keys(current.conversations).length,
        messages: Object.keys(current.messages).length,
        resources: Object.keys(current.resources).length,
        feedback: Object.keys(current.feedback).length,
        supportTickets: Object.keys(current.supportTickets).length
      }
    };
  }

  async function databaseTable(context, tableName, query) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    const blocked = new Set(['sessions', 'users']);
    assert(!blocked.has(tableName), 403, 'table_excluded', 'Credential and session data are excluded.');
    const collection = current[tableName];
    assert(collection && typeof collection === 'object', 404, 'table_not_found', 'The table was not found.');
    const items = Object.values(collection);
    const limit = Math.min(100, Number.parseInt(query.limit || '25', 10) || 25);
    const offset = Math.max(0, Number.parseInt(query.offset || '0', 10) || 0);
    return { items: items.slice(offset, offset + limit), total: items.length };
  }

  async function requests(context) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    return Object.values(current.learningRequests);
  }

  async function chatLogs(context) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    return Object.values(current.messages).map(message => ({
      id: message.id,
      conversationId: message.conversationId,
      senderId: message.senderId,
      createdAt: message.createdAt
    }));
  }

  async function chatCalls(context) {
    requireRole(context, ['admin', 'developer']);
    return [];
  }

  async function chatViolations(context) {
    requireRole(context, ['admin', 'developer']);
    return [];
  }

  return {
    announcements,
    chatCalls,
    chatLogs,
    chatViolations,
    chatMute,
    chatMuteRemove,
    createReport,
    database,
    databaseTable,
    deletionCancel,
    deletionChallenge,
    deletionConfirm,
    email,
    managementProfile,
    matchingAlgorithms,
    profile,
    publishAnnouncement,
    reports,
    requests,
    resources,
    restore,
    checkReport,
    setMatchingAlgorithm,
    updateRoles,
    updateStatus,
    userProfile,
    users
  };
}

module.exports = { createDeveloperService };
