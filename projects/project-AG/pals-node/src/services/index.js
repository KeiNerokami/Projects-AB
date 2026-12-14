const { createAccountsService } = require('./accounts');
const { createAnalyticsService } = require('./analytics');
const { createAuthenticationService } = require('./authentication');
const { createChatService } = require('./chat');
const { createDeveloperService } = require('./developer');
const { createFeedbackService } = require('./feedback');
const { createLearningService } = require('./learning');
const { createResourcesService } = require('./resources');
const { createScheduleService } = require('./schedule');
const { createSupportService } = require('./support');

function createServices({ store, masterKey, signingKey, delivery, now }) {
  const authentication = createAuthenticationService({ store, masterKey, signingKey, delivery, now });
  const accounts = createAccountsService({ store });
  const learning = createLearningService({ store });
  const schedule = createScheduleService({ store });
  const chat = createChatService({ store });
  const resources = createResourcesService({ store });
  const feedback = createFeedbackService({ store });
  const support = createSupportService({ store });
  const analytics = createAnalyticsService({ store });
  const developer = createDeveloperService({ store });
  return {
    accounts,
    analytics,
    authentication,
    chat,
    developer,
    feedback,
    learning,
    resources,
    schedule,
    support
  };
}

module.exports = { createServices };
