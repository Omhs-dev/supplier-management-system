// backend/srv/security/abuse.js
function now() { return Date.now(); }

class SlidingWindowLimiter {
  constructor() { this.hits = new Map(); }
  allow(key, limit, windowMs) {
    const t = now();
    const arr = this.hits.get(key) ?? [];
    const fresh = arr.filter(x => t - x < windowMs);
    if (fresh.length >= limit) return { ok: false, retryAfterMs: windowMs - (t - fresh[0]) };
    fresh.push(t);
    this.hits.set(key, fresh);
    return { ok: true };
  }
}

class FailureBlocker {
  constructor() { this.state = new Map(); }
  noteFailure(key, maxFails, windowMs, blockMs) {
    const t = now();
    const entry = this.state.get(key) ?? { fails: [], blockedUntil: 0 };
    if (entry.blockedUntil > t) return entry;

    entry.fails = entry.fails.filter(x => t - x < windowMs);
    entry.fails.push(t);

    if (entry.fails.length >= maxFails) {
      entry.blockedUntil = t + blockMs;
      entry.fails = [];
    }
    this.state.set(key, entry);
    return entry;
  }
  isBlocked(key) {
    const t = now();
    const entry = this.state.get(key);
    return entry?.blockedUntil > t ? entry.blockedUntil : 0;
  }
}

module.exports = { SlidingWindowLimiter, FailureBlocker };