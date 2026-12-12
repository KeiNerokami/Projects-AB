const path = require('node:path');
const { DATABASE_TYPES } = require('../config');
const { normalizeError } = require('./dblib/common');

const DEFAULT_DATABASE_PATH = path.resolve(__dirname, 'db', 'sec.db');

function loadDriver(type, configuration, options) {
  if (!DATABASE_TYPES.includes(type)) throw new Error(`Unsupported database type: ${type}.`);
  const modulePath = path.join(__dirname, 'dblib', `${type}.js`);
  try {
    const driverModule = require(modulePath);
    return driverModule.createDriver(configuration, options);
  } catch (error) {
    if (error.code === 'MODULE_NOT_FOUND') {
      const unavailable = new Error(`The ${type} driver or its package is unavailable.`);
      unavailable.code = 'DRIVER_UNAVAILABLE';
      throw unavailable;
    }
    throw error;
  }
}

function createManagedMeshDb(configuration, options = {}) {
  let current = null;
  let closed = false;
  let transition = null;
  let activeOperations = new Map();
  const ready = Promise.resolve().then(async () => {
    const driver = await loadDriver(configuration.type, configuration, options);
    if (await driver.healthCheck() !== true) {
      await driver.close();
      const error = new Error(`The ${configuration.type} database health check failed.`);
      error.code = 'DATABASE_HEALTH_CHECK_FAILED';
      throw error;
    }
    current = driver;
    managed.configFingerprint = JSON.stringify(configuration);
  });

  function invoke(method, args) {
    return ready.then(async () => {
      if (closed || !current) throw new Error('Database is not available.');
      const selectedDriver = current;
      const operationCount = activeOperations.get(selectedDriver) || 0;
      activeOperations.set(selectedDriver, operationCount + 1);
      try {
        if (typeof selectedDriver[method] !== 'function') {
          throw new Error(`Database driver does not implement ${method}.`);
        }
        return await selectedDriver[method](...args);
      } catch (error) {
        throw normalizeError(error);
      } finally {
        const remaining = (activeOperations.get(selectedDriver) || 1) - 1;
        if (remaining === 0) {
          activeOperations.delete(selectedDriver);
          const waiters = drainWaiters.get(selectedDriver) || [];
          drainWaiters.delete(selectedDriver);
          for (const resolve of waiters) resolve();
        } else {
          activeOperations.set(selectedDriver, remaining);
        }
      }
    });
  }

  const drainWaiters = new Map();
  async function drain(driver) {
    if (!activeOperations.has(driver)) return;
    await new Promise(resolve => {
      const waiters = drainWaiters.get(driver) || [];
      waiters.push(resolve);
      drainWaiters.set(driver, waiters);
    });
  }

  const managed = {
    type: configuration.type,
    ready,
    get currentType() { return current?.type || null; },
    configFingerprint: null,
    createUser: (...args) => invoke('createUser', args),
    findByUser: (...args) => invoke('findByUser', args),
    query: (...args) => invoke('query', args),
    read: (...args) => invoke('read', args),
    write: (...args) => invoke('write', args),
    transaction: (...args) => invoke('transaction', args),
    async switchTo(nextConfiguration, nextOptions = options) {
      await ready;
      if (closed) throw new Error('Database is closed.');
      if (transition) throw new Error('A database transition is already in progress.');
      transition = (async () => {
        let candidate;
        try {
          candidate = await loadDriver(nextConfiguration.type, nextConfiguration, nextOptions);
          if (await candidate.healthCheck() !== true) {
            throw new Error(`The ${nextConfiguration.type} database health check failed.`);
          }
        } catch (error) {
          if (candidate) {
            await Promise.resolve().then(() => candidate.close()).catch(closeError => {
              console.error('Unselected database cleanup failed:', {
                name: closeError.name,
                code: closeError.code
              });
            });
          }
          const transitionError = new Error(
            `Unable to initialize or health-check the ${nextConfiguration.type} database.`
          );
          transitionError.code = 'DATABASE_TRANSITION_FAILED';
          throw transitionError;
        }
        const previous = current;
        current = candidate;
        managed.type = nextConfiguration.type;
        managed.configFingerprint = JSON.stringify(nextConfiguration);
        if (previous) {
          await drain(previous);
          try {
            await previous.close();
          } catch (error) {
            console.error('Previous database close failed after transition:', {
              name: error.name,
              code: error.code
            });
          }
        }
      })();
      try {
        await transition;
      } finally {
        transition = null;
      }
    },
    async close() {
      await ready;
      if (transition) await transition;
      if (closed) return;
      closed = true;
      const driver = current;
      current = null;
      if (driver) {
        await drain(driver);
        await driver.close();
      }
    }
  };
  return managed;
}

function createMeshDb(databasePathOrConfiguration = DEFAULT_DATABASE_PATH, options = {}) {
  if (typeof databasePathOrConfiguration === 'string') {
    return loadDriver('sqlite', { dbpath: databasePathOrConfiguration }, options);
  }
  if (!databasePathOrConfiguration || typeof databasePathOrConfiguration !== 'object') {
    throw new TypeError('A database path or database configuration is required.');
  }
  return createManagedMeshDb(databasePathOrConfiguration, options);
}

module.exports = { createMeshDb, DEFAULT_DATABASE_PATH };
