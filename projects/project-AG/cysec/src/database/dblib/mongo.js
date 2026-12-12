const {
  validateUserRow,
  inspectDatabaseInput,
  rejectWithFinding
} = require('../secUnit');
const {
  normalizeResult,
  runSafely,
  unsupported
} = require('./common');

function assertSafeDocument(value, field = 'filter') {
  if (!value || typeof value !== 'object') return;
  for (const [key, nested] of Object.entries(value)) {
    if (key.startsWith('$') || inspectDatabaseInput(key, 'mongo', field).length) {
      rejectWithFinding(
        'mongo',
        'NOSQL_OPERATOR',
        'MongoDB operator syntax is not accepted in query input.',
        field
      );
    }
    assertSafeDocument(nested, field);
  }
}

function createDriver(config = {}) {
  if (!config.url) throw new Error('MongoDB url is required.');
  const { MongoClient } = require('mongodb');
  const client = new MongoClient(config.url);
  const ready = client.connect().then(() => {
    const collection = client.db(config.database).collection('User');
    return (async () => {
      await collection.createIndex({ normalizedUser: 1 }, { unique: true });
      await collection.createIndex({ Id: 1 }, { unique: true });
      const lastUser = await collection.find().sort({ Id: -1 }).limit(1).next();
      await client.db(config.database).collection('_cysec_counters').updateOne(
        { _id: 'userId' },
        { $max: { sequence: lastUser?.Id || 0 } },
        { upsert: true }
      );
    })();
  });
  const users = () => client.db(config.database).collection('User');

  async function operate(specification, session) {
    await ready;
    if (!specification || typeof specification !== 'object' ||
        typeof specification.operation !== 'string' ||
        !['find', 'findOne', 'insertOne', 'updateOne', 'deleteOne'].includes(specification.operation)) {
      throw new Error('Mongo query must use a supported structured operation.');
    }
    assertSafeDocument(specification.filter || {});
    assertSafeDocument(specification.document || {}, 'document');
    if (specification.operation === 'updateOne') {
      const update = specification.update || {};
      if (!Object.keys(update).length ||
          Object.keys(update).some(operator => !['$set', '$unset', '$inc'].includes(operator))) {
        throw new Error('Mongo updates must use the supported $set, $unset, or $inc operators.');
      }
      for (const value of Object.values(update)) assertSafeDocument(value, 'update');
    }
    const collection = client.db(config.database).collection(specification.collection || 'User');
    const options = session ? { session } : undefined;
    let result;
    switch (specification.operation) {
      case 'find':
        result = await collection.find(specification.filter || {}, options).toArray();
        return normalizeResult(result, result.length);
      case 'findOne':
        result = await collection.findOne(specification.filter || {}, options);
        return normalizeResult(result ? [result] : [], result ? 1 : 0);
      case 'insertOne':
        result = await collection.insertOne(specification.document, options);
        return normalizeResult([], result.acknowledged ? 1 : 0, result.insertedId);
      case 'updateOne':
        result = await collection.updateOne(specification.filter || {}, specification.update || {}, options);
        return normalizeResult([], result.modifiedCount);
      case 'deleteOne':
        result = await collection.deleteOne(specification.filter || {}, options);
        return normalizeResult([], result.deletedCount);
      default:
        return unsupported('query', 'mongo');
    }
  }

  return {
    type: 'mongo',
    async healthCheck() {
      await ready;
      await client.db(config.database).command({ ping: 1 });
      return true;
    },
    async createUser(user, hash, privateHash) {
      return runSafely(async () => {
        await ready;
        const counter = await client.db(config.database).collection('_cysec_counters')
          .findOneAndUpdate(
            { _id: 'userId' },
            { $inc: { sequence: 1 } },
            { returnDocument: 'after' }
          );
        const document = {
          Id: Number(counter.sequence),
          User: user,
          normalizedUser: user.toLocaleLowerCase('en-US'),
          hash,
          privateHash,
          createdon: new Date().toISOString()
        };
        await users().insertOne(document);
        return validateUserRow(document);
      });
    },
    async findByUser(user) {
      await ready;
      const row = await users().findOne({ normalizedUser: user.toLocaleLowerCase('en-US') });
      return row ? validateUserRow(row) : null;
    },
    query: specification => runSafely(() => operate(specification)),
    read: specification => runSafely(() => {
      if (!['find', 'findOne'].includes(specification?.operation)) {
        throw new Error('Mongo read supports only find and findOne operations.');
      }
      return operate(specification);
    }),
    write: specification => runSafely(() => {
      if (!['insertOne', 'updateOne', 'deleteOne'].includes(specification?.operation)) {
        throw new Error('Mongo write requires insertOne, updateOne, or deleteOne.');
      }
      return operate(specification);
    }),
    async transaction(callback) {
      await ready;
      const session = client.startSession();
      try {
        let value;
        await session.withTransaction(async () => {
          value = await callback({
            query: specification => operate(specification, session),
            read: specification => operate(specification, session),
            write: specification => operate(specification, session)
          });
        });
        return value;
      } finally {
        await session.endSession();
      }
    },
    async close() {
      await client.close();
    }
  };
}

module.exports = { createDriver };
