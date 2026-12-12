function timestampFresh(timestamp, nowMs, skewSeconds = 60) {
  if (!Number.isSafeInteger(timestamp) || !Number.isSafeInteger(nowMs)) return false;
  const nowSeconds = Math.floor(nowMs / 1000);
  return Math.abs(nowSeconds - timestamp) <= skewSeconds;
}

module.exports = { timestampFresh };
