const { assert } = require('../shared/errors');
const { createRecord } = require('../shared/model');
const { requireRole, requireUser } = require('./common');
const crypto = require('node:crypto');

function createSupportService({ store }) {
  async function state() {
    return store.read('pals');
  }
  async function save(value) {
    await store.write('pals', value);
  }

  async function agents(context) {
    requireRole(context, ['admin', 'developer', 'student', 'tutor', 'tutee']);
    const current = await state();
    return Object.values(current.users).filter(user =>
      user.status === 'active' && ['admin', 'developer', 'tutor'].includes(user.role));
  }

  async function list(context) {
    const user = requireUser(context);
    const current = await state();
    return Object.values(current.supportTickets).filter(ticket => ticket.requesterId === user.id);
  }

  async function get(context, id) {
    const user = requireUser(context);
    const current = await state();
    const ticket = current.supportTickets[id];
    assert(ticket && ticket.requesterId === user.id, 404, 'ticket_not_found', 'The support ticket was not found.');
    return ticket;
  }

  async function create(context, input) {
    const user = requireUser(context);
    assert(input.subject && input.message, 400, 'invalid_ticket', 'A subject and message are required.');
    const current = await state();
    const candidates = Object.values(current.users).filter(candidate =>
      candidate.status === 'active' && ['admin', 'developer', 'tutor'].includes(candidate.role));
    assert(candidates.length, 503, 'no_support_agent', 'No support agent is available.');
    const assigned = input.agentId && current.users[input.agentId]
      ? current.users[input.agentId]
      : candidates[crypto.randomInt(candidates.length)];
    const ticket = createRecord('ticket', {
      requesterId: user.id,
      assignedTo: assigned.id,
      subject: input.subject,
      status: 'open',
      messages: [{ senderId: user.id, text: input.message, createdAt: new Date().toISOString() }]
    });
    current.supportTickets[ticket.id] = ticket;
    await save(current);
    return ticket;
  }

  async function addMessage(context, id, input) {
    const user = requireUser(context);
    assert(input.text, 400, 'invalid_message', 'Message text is required.');
    const current = await state();
    const ticket = current.supportTickets[id];
    assert(ticket && ticket.requesterId === user.id, 404, 'ticket_not_found', 'The support ticket was not found.');
    assert(ticket.status === 'open', 409, 'ticket_closed', 'The support ticket is closed.');
    ticket.messages.push({ senderId: user.id, text: input.text, createdAt: new Date().toISOString() });
    ticket.updatedAt = new Date().toISOString();
    await save(current);
    return ticket;
  }

  async function adminList(context) {
    requireRole(context, ['admin', 'developer']);
    const current = await state();
    return Object.values(current.supportTickets);
  }

  async function adminReply(context, id, input) {
    requireRole(context, ['admin', 'developer']);
    assert(input.text, 400, 'invalid_message', 'Message text is required.');
    const current = await state();
    const ticket = current.supportTickets[id];
    assert(ticket, 404, 'ticket_not_found', 'The support ticket was not found.');
    ticket.messages.push({ senderId: context.user.id, text: input.text, createdAt: new Date().toISOString() });
    ticket.updatedAt = new Date().toISOString();
    await save(current);
    return ticket;
  }

  return { addMessage, adminList, adminReply, agents, create, get, list };
}

module.exports = { createSupportService };
