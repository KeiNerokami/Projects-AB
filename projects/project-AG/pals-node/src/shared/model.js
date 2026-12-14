const { randomId } = require('./crypto');

function initialState() {
  return {
    users: {},
    sessions: {},
    pending: {},
    learningRequests: {},
    connections: {},
    learningSessions: {},
    schedule: {},
    conversations: {},
    messages: {},
    resources: {},
    feedback: {},
    supportTickets: {},
    analyticsConsent: {},
    analyticsEvents: [],
    developer: {
      users: {},
      announcements: [],
      matchingAlgorithm: 'weighted',
      pages: {}
    },
    reports: [],
    audits: []
  };
}

function createRecord(type, values = {}) {
  return {
    id: randomId(type),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...values
  };
}

module.exports = { createRecord, initialState };
