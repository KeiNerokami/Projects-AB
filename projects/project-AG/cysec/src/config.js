const fs = require('node:fs');
const path = require('node:path');
const YAML = require('yaml');

const CONFIG_PATH = path.resolve(__dirname, '..', 'config.yaml');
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

async function readYamlAsync(filePath, optional = false) {
  try {
    return YAML.parse(await fs.promises.readFile(filePath, 'utf8')) || {};
  } catch (error) {
    if (optional && error.code === 'ENOENT') return {};
    throw new Error(`Unable to read configuration file ${path.basename(filePath)}: ${error.message}`);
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

function validateConfig(config) {
  if (process.env.PORT !== undefined) config.port = Number(process.env.PORT);
  if (process.env.HOST !== undefined) config.host = process.env.HOST;
  if (process.env.SEC_DB_PATH && config.database.type === 'sqlite') {
    config.database.sqlite.dbpath = process.env.SEC_DB_PATH;
  }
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

function loadConfig({ configPath = CONFIG_PATH } = {}) {
  const defaults = readYaml(EXAMPLE_PATH);
  const overrides = readYaml(configPath, true);
  return validateConfig(mergeConfig(defaults, overrides));
}

async function loadConfigAsync({ configPath = CONFIG_PATH } = {}) {
  const [defaults, overrides] = await Promise.all([
    readYamlAsync(EXAMPLE_PATH),
    readYamlAsync(configPath, true)
  ]);
  return validateConfig(mergeConfig(defaults, overrides));
}

module.exports = {
  CONFIG_PATH,
  DATABASE_TYPES,
  EXAMPLE_PATH,
  loadConfig,
  loadConfigAsync
};
