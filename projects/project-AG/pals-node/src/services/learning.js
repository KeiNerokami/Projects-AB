const { assert } = require('../shared/errors');
const { createRecord } = require('../shared/model');
const { requireUser } = require('./common');

function createLearningService({ store }) {
  async function state() {
    return store.read('pals');
  }
  async function save(value) {
    await store.write('pals', value);
  }

  async function listRequests(context) {
    const user = requireUser(context);
    const current = await state();
    return Object.values(current.learningRequests).filter(request => request.userId === user.id);
  }

  async function tutors(context) {
    requireUser(context);
    const current = await state();
    return Object.values(current.users).filter(user =>
      user.status === 'active' && user.role.includes('tutor'));
  }

  async function tutees(context) {
    requireUser(context);
    const current = await state();
    return Object.values(current.learningRequests).filter(request => request.status === 'open');
  }

  async function dashboard(context) {
    const user = requireUser(context);
    const current = await state();
    return {
      learningRequests: Object.values(current.learningRequests).filter(request => request.userId === user.id).length,
      sessions: Object.values(current.learningSessions).filter(session => session.participants?.includes(user.id)).length,
      conversations: Object.values(current.conversations).filter(conversation => conversation.participants.includes(user.id)).length
    };
  }

  async function createRequest(context, input) {
    const user = requireUser(context);
    assert(input.subject && typeof input.subject === 'string', 400, 'invalid_request', 'A subject is required.');
    const current = await state();
    const request = createRecord('request', {
      userId: user.id,
      subject: input.subject,
      status: 'open',
      details: input.details || {}
    });
    current.learningRequests[request.id] = request;
    await save(current);
    return request;
  }

  async function deleteRequest(context, id) {
    const user = requireUser(context);
    const current = await state();
    const request = current.learningRequests[id];
    assert(request && request.userId === user.id, 404, 'request_not_found', 'The learning request was not found.');
    assert(request.status === 'open', 409, 'request_not_open', 'Only open requests can be deleted.');
    delete current.learningRequests[id];
    await save(current);
    return { deleted: true };
  }

  async function recommendations(context, query) {
    const user = requireUser(context);
    const current = await state();
    const direction = query.direction === 'tutees' ? 'tutees' : 'tutors';
    const candidates = Object.values(current.users).filter(candidate =>
      candidate.id !== user.id && candidate.status === 'active' &&
      (direction === 'tutors' ? candidate.role.includes('tutor') : candidate.role.includes('tutee')));
    return candidates.map(candidate => ({
      userId: candidate.id,
      role: candidate.role,
      score: 1
    }));
  }

  async function connect(context, input) {
    const user = requireUser(context);
    const current = await state();
    const request = current.learningRequests[input.requestId];
    assert(request && request.status === 'open', 404, 'request_not_available', 'The learning request is not available.');
    const peer = current.users[input.peerId];
    assert(peer && peer.status === 'active', 404, 'peer_not_found', 'The peer was not found.');
    const connection = createRecord('connection', {
      requestId: request.id,
      tutorId: request.userId,
      tuteeId: peer.id,
      status: 'pending'
    });
    const session = createRecord('learning-session', {
      connectionId: connection.id,
      participants: [request.userId, peer.id],
      status: 'pending',
      startAt: input.startAt,
      endAt: input.endAt
    });
    request.status = 'matched';
    current.connections[connection.id] = connection;
    current.learningSessions[session.id] = session;
    await save(current);
    return { connection, session };
  }

  async function listSessions(context) {
    const user = requireUser(context);
    const current = await state();
    return Object.values(current.learningSessions).filter(session => session.participants.includes(user.id));
  }

  async function createSession(context, input) {
    const user = requireUser(context);
    assert(Array.isArray(input.participants) && input.startAt && input.endAt,
      400, 'invalid_session', 'Participants and start/end times are required.');
    const current = await state();
    const session = createRecord('learning-session', {
      ownerId: user.id,
      participants: input.participants,
      startAt: input.startAt,
      endAt: input.endAt,
      status: 'pending'
    });
    current.learningSessions[session.id] = session;
    await save(current);
    return session;
  }

  async function updateSession(context, id, input) {
    const user = requireUser(context);
    const current = await state();
    const session = current.learningSessions[id];
    assert(session && session.participants.includes(user.id), 404, 'session_not_found', 'The session was not found.');
    if (input.status) session.status = input.status;
    session.updatedAt = new Date().toISOString();
    await save(current);
    return session;
  }

  async function reschedule(context, id, input) {
    const session = await updateSession(context, id, {});
    assert(input.startAt && input.endAt, 400, 'invalid_schedule', 'Start and end times are required.');
    const current = await state();
    current.learningSessions[id].startAt = input.startAt;
    current.learningSessions[id].endAt = input.endAt;
    current.learningSessions[id].updatedAt = new Date().toISOString();
    await save(current);
    return current.learningSessions[id];
  }

  return {
    connect,
    createRequest,
    createSession,
    deleteRequest,
    dashboard,
    listRequests,
    listSessions,
    recommendations,
    reschedule,
    tutors,
    tutees,
    updateSession
  };
}

module.exports = { createLearningService };
