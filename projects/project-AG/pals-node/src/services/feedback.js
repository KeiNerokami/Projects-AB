const { assert } = require('../shared/errors');
const { createRecord } = require('../shared/model');
const { requireUser } = require('./common');

function createFeedbackService({ store }) {
  async function state() {
    return store.read('pals');
  }
  async function save(value) {
    await store.write('pals', value);
  }

  async function list(context) {
    requireUser(context);
    const current = await state();
    return Object.values(current.feedback);
  }

  async function create(context, input) {
    const user = requireUser(context);
    assert(input.text && input.text.length <= 2_000, 400, 'invalid_feedback', 'Feedback text is required.');
    const current = await state();
    const post = createRecord('feedback', {
      authorId: user.id,
      text: input.text,
      upvotes: {},
      downvotes: {}
    });
    current.feedback[post.id] = post;
    await save(current);
    return post;
  }

  async function vote(context, id, direction) {
    const user = requireUser(context);
    const current = await state();
    const post = current.feedback[id];
    assert(post, 404, 'feedback_not_found', 'The feedback post was not found.');
    const target = direction === 'down' ? post.downvotes : post.upvotes;
    const opposite = direction === 'down' ? post.upvotes : post.downvotes;
    delete opposite[user.id];
    target[user.id] = target[user.id] ? null : true;
    await save(current);
    return post;
  }

  return {
    create,
    list,
    upvote: (context, id) => vote(context, id, 'up'),
    downvote: (context, id) => vote(context, id, 'down'),
    vote
  };
}

module.exports = { createFeedbackService };
