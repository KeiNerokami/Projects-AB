const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');
const YAML = require('yaml');

const ENV_PATH = path.resolve(__dirname, '..', '.env');
const EXAMPLE_PATH = path.resolve(__dirname, '..', 'config.example.yaml');
const DATABASE_TYPES = Object.freeze([
  'sqlite', 'mariadb', 'postgresql', 'mssql', 'redis', 'mongo',
  'turso', 'd1', 'neon', 'supab'
]);

function readYaml(filePath, optional = false) {
  try {
    return YAML.parse(fs.readFileSync(filePath, 'utf8')) || {};
  } catch (error) {
    if (optional && error.code === 'ENOENT') return {};
    throw new Error(`Unable to read configuration file ${path.basename(filePath)}: ${error.message}`);
  }
}

function readEnv(filePath, optional = false) {
  try {
    return dotenv.parse(fs.readFileSync(filePath));
  } catch (error) {
    if (optional && error.code === 'ENOENT') return {};
    throw new Error(`Unable to read environment file ${path.basename(filePath)}: ${error.message}`);
  }
}

async function readYamlAsync(filePath, optional = false) {
  try {
    return YAML.parse(await fs.promises.readFile(filePath, 'utf8')) || {};
  } catch (error) {
    if (optional && error.code === 'ENOENT') return {};
    throw new Error(`Unable to read configuration file ${path.basename(filePath)}: ${error.message}`);
  }
}

async function readEnvAsync(filePath, optional = false) {
  try {
    return dotenv.parse(await fs.promises.readFile(filePath));
  } catch (error) {
    if (optional && error.code === 'ENOENT') return {};
    throw new Error(`Unable to read environment file ${path.basename(filePath)}: ${error.message}`);
  }
}

function mergeConfig(defaults, overrides) {
  const result = { ...defaults };
  for (const [key, value] of Object.entries(overrides)) {
    if (value && typeof value === 'object' && !Array.isArray(value) &&
        defaults[key] && typeof defaults[key] === 'object' && !Array.isArray(defaults[key])) {
      result[key] = mergeConfig(defaults[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

function parseBoolean(value) {
  if (value === undefined) return undefined;
  if (typeof value === 'boolean') return value;
  if (/^(?:true|1)$/i.test(value)) return true;
  if (/^(?:false|0)$/i.test(value)) return false;
  throw new Error(`Expected a boolean environment value, received "${value}".`);
}

function parseInteger(value) {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) throw new Error(`Expected an integer environment value, received "${value}".`);
  return parsed;
}

function envOverrides(environment) {
  const database = {};
  const set = (name, value) => {
    if (value !== undefined) database[name] = value;
  };
  set('host', environment.MARIADB_HOST);
  set('port', parseInteger(environment.MARIADB_PORT));
  set('user', environment.MARIADB_USER);
  set('password', environment.MARIADB_PASSWORD);
  set('database', environment.MARIADB_DATABASE);
  const mariadb = { ...database };
  const postgresql = {
    host: environment.POSTGRESQL_HOST,
    port: parseInteger(environment.POSTGRESQL_PORT),
    user: environment.POSTGRESQL_USER,
    password: environment.POSTGRESQL_PASSWORD,
    database: environment.POSTGRESQL_DATABASE,
    ssl: parseBoolean(environment.POSTGRESQL_SSL)
  };
  const mssql = {
    host: environment.MSSQL_HOST,
    port: parseInteger(environment.MSSQL_PORT),
    user: environment.MSSQL_USER,
    password: environment.MSSQL_PASSWORD,
    database: environment.MSSQL_DATABASE,
    encrypt: parseBoolean(environment.MSSQL_ENCRYPT)
  };
  const redis = {
    url: environment.REDIS_URL,
    password: environment.REDIS_PASSWORD,
    database: parseInteger(environment.REDIS_DATABASE),
    tls: parseBoolean(environment.REDIS_TLS)
  };
  const mongo = {
    url: environment.MONGO_URL,
    database: environment.MONGO_DATABASE
  };
  const turso = {
    url: environment.TURSO_URL,
    authToken: environment.TURSO_AUTH_TOKEN
  };
  const d1 = {
    accountId: environment.D1_ACCOUNT_ID,
    databaseId: environment.D1_DATABASE_ID,
    apiToken: environment.D1_API_TOKEN
  };
  const neon = { connectionString: environment.NEON_CONNECTION_STRING };
  const supab = {
    url: environment.SUPAB_URL,
    anonKey: environment.SUPAB_ANON_KEY,
    serviceRoleKey: environment.SUPAB_SERVICE_ROLE_KEY
  };

  const overrides = {
    port: parseInteger(environment.PORT),
    host: environment.HOST,
    allowedSite: environment.ALLOWED_SITE
      ? environment.ALLOWED_SITE.split(',').map(value => value.trim()).filter(Boolean)
      : undefined,
    database: {
      type: environment.DATABASE_TYPE,
      sqlite: { dbpath: environment.SEC_DB_PATH || environment.SQLITE_DBPATH },
      mariadb,
      postgresql,
      mssql,
      redis,
      mongo,
      turso,
      d1,
      neon,
      supab
    }
  };
  return JSON.parse(JSON.stringify(overrides, (_key, value) => value === undefined ? undefined : value));
}

function validateConfig(config) {
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65_535) {
    throw new Error('Configuration port must be an integer from 1 to 65535.');
  }
  if (typeof config.host !== 'string' || config.host.length === 0) {
    throw new Error('Configuration host must be a non-empty string.');
  }
  if (!Array.isArray(config.allowedSite) ||
      config.allowedSite.some(site => typeof site !== 'string' || !site.trim())) {
    throw new Error('Configuration allowedSite must be a list of non-empty host names.');
  }
  if (!config.database || !DATABASE_TYPES.includes(config.database.type)) {
    throw new Error(`Configuration database.type must be one of: ${DATABASE_TYPES.join(', ')}.`);
  }
  return config;
}

function loadConfig({
  envPath = ENV_PATH,
  defaultsPath = EXAMPLE_PATH,
  processEnv = process.env
} = {}) {
  const defaults = readYaml(defaultsPath);
  const fileEnvironment = readEnv(envPath, true);
  const environment = { ...fileEnvironment, ...processEnv };
  return validateConfig(mergeConfig(defaults, envOverrides(environment)));
}

async function loadConfigAsync({
  envPath = ENV_PATH,
  defaultsPath = EXAMPLE_PATH,
  processEnv = process.env
} = {}) {
  const [defaults, overrides] = await Promise.all([
    readYamlAsync(defaultsPath),
    readEnvAsync(envPath, true)
  ]);
  const environment = { ...overrides, ...processEnv };
  return validateConfig(mergeConfig(defaults, envOverrides(environment)));
}

module.exports = {
  DATABASE_TYPES,
  ENV_PATH,
  EXAMPLE_PATH,
  loadConfig,
  loadConfigAsync
};
