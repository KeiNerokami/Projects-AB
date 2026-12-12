const { constantTimeEqual } = require('../security/secutil');

function matchedCounter(start, end, counter, mac, expectedMac) {
  for (let candidate = start; candidate <= end; candidate += 1) {
    if (candidate === counter && constantTimeEqual(mac, expectedMac(candidate))) return candidate;
  }
  return null;
}

module.exports = { matchedCounter };
