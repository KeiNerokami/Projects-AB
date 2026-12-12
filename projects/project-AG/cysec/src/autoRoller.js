const { loadConfigAsync } = require('./config');

function createAutoRoller({
  meshdb,
  configLoader = loadConfigAsync,
  intervalMs = 1000,
  onError = error => {
    console.error('Database configuration transition failed:', {
      name: error.name,
      code: error.code
    });
  }
}) {
  let timer = null;
  let polling = false;
  let transitioning = false;
  let pendingConfiguration = null;
  let lastFailedFingerprint = null;
  let lastFailureTime = 0;
  let failureReported = false;
  const retryDelayMs = 30_000;

  async function transitionQueue() {
    if (transitioning) return;
    transitioning = true;
    try {
      while (pendingConfiguration) {
        const configuration = pendingConfiguration;
        pendingConfiguration = null;
        const fingerprint = JSON.stringify(configuration.database);
        if (fingerprint === meshdb.configFingerprint) continue;
        if (fingerprint === lastFailedFingerprint &&
            Date.now() - lastFailureTime < retryDelayMs) continue;
        try {
          await meshdb.switchTo(configuration.database);
          lastFailedFingerprint = null;
          failureReported = false;
        } catch (error) {
          if (fingerprint !== lastFailedFingerprint) failureReported = false;
          lastFailedFingerprint = fingerprint;
          lastFailureTime = Date.now();
          if (!failureReported) onError(error);
          failureReported = true;
        }
      }
    } finally {
      transitioning = false;
    }
  }

  async function checkForChanges() {
    if (polling) return;
    polling = true;
    try {
      const configuration = await configLoader();
      if (JSON.stringify(configuration.database) !== meshdb.configFingerprint) {
        pendingConfiguration = configuration;
        void transitionQueue();
      }
    } catch (error) {
      onError(error);
    } finally {
      polling = false;
    }
  }

  return {
    start() {
      if (timer) return;
      timer = setInterval(() => { void checkForChanges(); }, intervalMs);
      timer.unref?.();
      void checkForChanges();
    },
    async stop() {
      if (timer) clearInterval(timer);
      timer = null;
      while (polling || transitioning) {
        await new Promise(resolve => setTimeout(resolve, 5));
      }
    },
    checkForChanges
  };
}

module.exports = { createAutoRoller };
