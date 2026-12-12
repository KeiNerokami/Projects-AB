const { defineConfig } = require('vite');
const { loadConfig } = require('./src/config');

const config = loadConfig();

module.exports = defineConfig({
  server: {
    proxy: {
      '/api': `http://${config.host}:${config.port}`
    }
  }
});
