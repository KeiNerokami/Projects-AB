/**
 * The Atomic 
 * The job is simple compare-and-swap on the counter, 
 * so two simultaneous requests can't both consume the counter value.
 * */ 

// Its so long, it somehow complicates everything.
async function atomicCompareAndSet(store, sid, expected, next) { return store.compareAndSetCounter(sid, expected, next); }

module.exports = { atomicCompareAndSet };
