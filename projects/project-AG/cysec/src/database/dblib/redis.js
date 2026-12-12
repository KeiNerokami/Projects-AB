const {
  validateUserRow,
  inspectDatabaseInput,
  rejectWithFinding
} = require('../secUnit');
const { normalizeResult, runSafely } = require('./common');

const CREATE_USER = `
  if redis.call('EXISTS', KEYS[1]) == 1 then return false end
  local id = redis.call('INCR', KEYS[3])
  local record = KEYS[2] .. id
  redis.call('HSET', record, 'Id', id, 'User', ARGV[1], 'hash', ARGV[2], 'privateHash', ARGV[3], 'createdon', ARGV[4])
  redis.call('SET', KEYS[1], id)
  return id
`;
const SAFE_COMMANDS = new Set([
  'GET', 'MGET', 'HGET', 'HMGET', 'HGETALL', 'EXISTS', 'TTL', 'PTTL',
  'SET', 'MSET', 'HSET', 'HMSET', 'DEL', 'UNLINK', 'INCR', 'DECR'
]);

function createDriver(config = {}) {
  const redis = require('redis');
  const client = redis.createClient({
    url: config.url,
    password: config.password || undefined,
    database: config.database || 0,
    socket: config.tls ? { tls: true, rejectUnauthorized: true } : undefined
  });
  const prefix = 'cysec';
  const ready = client.connect();

  async function execute(command, args = []) {
    await ready;
    if (typeof command !== 'string' || !SAFE_COMMANDS.has(command.toUpperCase()) ||
        !Array.isArray(args)) {
      throw new Error('Redis query requires an allowed command and a separate argument array.');
    }
    const findings = args.flatMap((arg, index) =>
      typeof arg === 'string' ? inspectDatabaseInput(arg, 'redis', `arguments[${index}]`) : []);
    if (findings.length) {
      rejectWithFinding('redis', findings[0].code, findings[0].message, findings[0].field);
    }
    const result = await client.sendCommand([command.toUpperCase(), ...args.map(String)]);
    const rows = Array.isArray(result) ? result : result === null ? [] : [result];
    return normalizeResult(rows, rows.length, null);
  }

  return {
    type: 'redis',
    async healthCheck() {
      await ready;
      return (await client.ping()) === 'PONG';
    },
    async createUser(user, hash, privateHash) {
      return runSafely(async () => {
        await ready;
        const id = await client.eval(CREATE_USER, {
          keys: [`${prefix}:user:${user.toLowerCase()}`, `${prefix}:record:`, `${prefix}:next-id`],
          arguments: [user, hash, privateHash, new Date().toISOString()]
        });
        if (id === null || id === false) {
          const error = new Error('User already exists.');
          error.code = 'USER_EXISTS';
          throw error;
        }
        const record = `${prefix}:record:${id}`;
        return validateUserRow({
          Id: Number(id),
          User: user,
          hash,
          privateHash,
          createdon: await client.hGet(record, 'createdon')
        });
      });
    },
    async findByUser(user) {
      await ready;
      const id = await client.get(`${prefix}:user:${user.toLowerCase()}`);
      if (!id) return null;
      const row = await client.hGetAll(`${prefix}:record:${id}`);
      return Object.keys(row).length ? validateUserRow({ ...row, Id: Number(row.Id) }) : null;
    },
    query: (command, args = []) => runSafely(() => execute(command, args)),
    read: (command, args = []) => runSafely(() => execute(command, args)),
    write: (command, args = []) => runSafely(() => execute(command, args)),
    async transaction(callback) {
      await ready;
      const multi = client.multi();
      const queue = async (command, args = []) => {
        if (typeof command !== 'string' || !SAFE_COMMANDS.has(command.toUpperCase()) ||
            !Array.isArray(args)) {
          throw new Error('Redis transaction requires allowed commands and separate arguments.');
        }
        for (const [index, argument] of args.entries()) {
          if (typeof argument === 'string' && inspectDatabaseInput(argument, 'redis', `arguments[${index}]`).length) {
            rejectWithFinding(
              'redis',
              'REDIS_ARGUMENT',
              'Redis command arguments cannot contain control characters.',
              `arguments[${index}]`
            );
          }
        }
        multi.addCommand([command.toUpperCase(), ...args.map(String)]);
      };
      const value = await callback({ query: queue, read: queue, write: queue });
      await multi.exec();
      return value;
    },
    async close() {
      try {
        await ready;
      } finally {
        if (client.isOpen) await client.quit();
      }
    }
  };
}

module.exports = { createDriver };
