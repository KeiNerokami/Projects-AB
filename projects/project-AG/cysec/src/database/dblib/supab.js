const { validateUserRow, inspectDatabaseInput } = require('../secUnit');
const { normalizeResult, runSafely, unsupported } = require('./common');

const SAFE_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

function createDriver(config = {}) {
  const { createClient } = require('@supabase/supabase-js');
  const key = config.serviceRoleKey || config.anonKey;
  if (!config.url || !key) throw new Error('Supabase url and anonKey or serviceRoleKey are required.');
  const client = createClient(config.url, key);

  function table(name = 'User') {
    if (!SAFE_IDENTIFIER.test(name)) throw new Error('Supabase table name is invalid.');
    return client.from(name);
  }
  function applyFilters(builder, filters = {}) {
    for (const [column, value] of Object.entries(filters)) {
      if (!SAFE_IDENTIFIER.test(column) || inspectDatabaseInput(column, 'supab').length) {
        throw new Error('Supabase filter columns must be safe identifiers.');
      }
      if (value === null) builder = builder.is(column, null);
      else if (Array.isArray(value)) builder = builder.in(column, value);
      else builder = builder.eq(column, value);
    }
    return builder;
  }
  async function operate(spec) {
    if (!spec || typeof spec !== 'object') throw new Error('Supabase query requires a structured operation.');
    let result;
    const collection = table(spec.table);
    if (spec.operation === 'select' || !spec.operation) {
      result = await applyFilters(collection.select(spec.columns || '*'), spec.filters);
    } else if (spec.operation === 'insert') {
      result = await collection.insert(spec.values).select();
    } else if (spec.operation === 'update') {
      result = await applyFilters(collection.update(spec.values), spec.filters).select();
    } else if (spec.operation === 'delete') {
      result = await applyFilters(collection.delete(), spec.filters).select();
    } else {
      return unsupported('query operation', 'supab');
    }
    if (result.error) {
      const error = new Error('Supabase database operation failed.');
      error.code = result.error.code || 'DATABASE_ERROR';
      throw error;
    }
    const rows = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
    return normalizeResult(rows, rows.length);
  }

  return {
    type: 'supab',
    async healthCheck() {
      const result = await client.from('User').select('Id').limit(1);
      if (result.error) throw new Error('Supabase health check failed.');
      return true;
    },
    async createUser(user, hash, privateHash) {
      return runSafely(async () => {
        const result = await client.from('User').insert({
          User: user,
          hash,
          privateHash,
          createdon: new Date().toISOString()
        }).select('Id,User,hash,privateHash,createdon').single();
        if (result.error) {
          const error = new Error('Supabase database operation failed.');
          error.code = result.error.code || 'DATABASE_ERROR';
          throw error;
        }
        return validateUserRow({ ...result.data, Id: Number(result.data.Id) });
      });
    },
    async findByUser(user) {
      const result = await client.from('User').select('Id,User,hash,privateHash,createdon')
        .ilike('User', user.replace(/[\\%_]/g, '\\$&')).limit(1).maybeSingle();
      if (result.error) {
        const error = new Error('Supabase database operation failed.');
        error.code = result.error.code || 'DATABASE_ERROR';
        throw error;
      }
      return result.data ? validateUserRow({ ...result.data, Id: Number(result.data.Id) }) : null;
    },
    query: spec => runSafely(() => operate(spec)),
    read: spec => runSafely(() => operate({ ...spec, operation: 'select' })),
    write: spec => runSafely(() => operate(spec)),
    transaction() {
      return unsupported('transaction', 'supab');
    },
    async close() {}
  };
}

module.exports = { createDriver };
