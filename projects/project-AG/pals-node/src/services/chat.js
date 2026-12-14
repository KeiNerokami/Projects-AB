const { assert } = require('../shared/errors');
const { createRecord } = require('../shared/model');
const { requireRole, requireUser } = require('./common');

function createChatService({ store }) {
  async function state() {
    return store.read('pals');
  }
  async function save(value) {
    await store.write('pals', value);
  }

  async function listConversations(context) {
    const user = requireUser(context);
    const current = await state();
    return Object.values(current.conversations).filter(conversation => conversation.participants.includes(user.id));
  }

  async function searchStudents(context, query) {
    requireRole(context, ['tutor', 'admin', 'developer']);
    const current = await state();
    const term = String(query.query || '').toLowerCase();
    return Object.values(current.users).filter(user =>
      user.status === 'active' && user.role.includes('tutee') &&
      (!term || user.email.toLowerCase().includes(term) || user.profile.name?.toLowerCase().includes(term)));
  }

  async function directConversation(context, input) {
    const user = requireUser(context);
    assert(input.peerId, 400, 'invalid_peer', 'A peer is required.');
    const current = await state();
    const existing = Object.values(current.conversations).find(conversation =>
      conversation.type === 'direct' && conversation.participants.includes(user.id) &&
      conversation.participants.includes(input.peerId));
    if (existing) return existing;
    const conversation = createRecord('conversation', {
      type: 'direct',
      participants: [user.id, input.peerId],
      messages: []
    });
    current.conversations[conversation.id] = conversation;
    await save(current);
    return conversation;
  }

  async function messages(context, conversationId, query) {
    const user = requireUser(context);
    const current = await state();
    const conversation = current.conversations[conversationId];
    assert(conversation && conversation.participants.includes(user.id),
      404, 'conversation_not_found', 'The conversation was not found.');
    const ids = conversation.messages.slice(-(Number.parseInt(query.limit || '100', 10) || 100));
    return ids.map(id => current.messages[id]).filter(Boolean);
  }

  async function announcements(context) {
    requireUser(context);
    const current = await state();
    return current.developer.announcements.filter(item => item.published);
  }

  async function sendMessage(context, conversationId, input) {
    const user = requireUser(context);
    assert(typeof input.text === 'string' && input.text.length > 0 && input.text.length <= 2_000,
      400, 'invalid_message', 'Message text must be 1-2,000 characters.');
    assert(input.clientId, 400, 'invalid_message', 'A client id is required.');
    const current = await state();
    const conversation = current.conversations[conversationId];
    assert(conversation && conversation.participants.includes(user.id),
      404, 'conversation_not_found', 'The conversation was not found.');
    const duplicate = Object.values(current.messages).find(message =>
      message.senderId === user.id && message.clientId === input.clientId);
    if (duplicate) return duplicate;
    const message = createRecord('message', {
      conversationId,
      senderId: user.id,
      clientId: input.clientId,
      text: input.text,
      reactions: {}
    });
    current.messages[message.id] = message;
    conversation.messages.push(message.id);
    await save(current);
    return message;
  }

  async function react(context, messageId, input) {
    const user = requireUser(context);
    const current = await state();
    const message = current.messages[messageId];
    assert(message, 404, 'message_not_found', 'The message was not found.');
    const conversation = current.conversations[message.conversationId];
    assert(conversation.participants.includes(user.id), 403, 'forbidden', 'Conversation access is required.');
    const allowed = ['like', 'helpful', 'agree'];
    assert(allowed.includes(input.reaction), 400, 'invalid_reaction', 'The reaction is not allowed.');
    message.reactions[user.id] = message.reactions[user.id] === input.reaction ? null : input.reaction;
    await save(current);
    return message;
  }

  return {
    announcements,
    directConversation,
    listConversations,
    messages,
    react,
    searchStudents,
    sendMessage
  };
}

module.exports = { createChatService };
