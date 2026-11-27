/**
 * Minimal in-memory sliding-window rate limiter.
 *
 * Caveat (documented in the README): on serverless platforms such as Vercel,
 * each instance has its own memory, so this is a best-effort guard against
 * accidental floods, not a hard guarantee. Swap in Upstash Redis if the
 * deployment becomes public.
 */

export function createRateLimiter({ now = () => Date.now() } = {}) {
  const hits = new Map(); // key -> number[] (timestamps, ms)
  let lastSweep = now();

  function sweep(windowMs, t) {
    if (t - lastSweep < windowMs && hits.size < 5000) return;
    lastSweep = t;
    for (const [key, stamps] of hits) {
      if (stamps.length === 0 || t - stamps[stamps.length - 1] > windowMs) hits.delete(key);
    }
  }

  return {
    /** @returns {{ok: boolean, remaining: number, retryAfterSeconds: number}} */
    check(key, { max, windowSeconds }) {
      const windowMs = windowSeconds * 1000;
      const t = now();
      sweep(windowMs, t);

      const stamps = (hits.get(key) || []).filter((s) => t - s < windowMs);
      if (stamps.length >= max) {
        hits.set(key, stamps);
        const retryAfterSeconds = Math.max(1, Math.ceil((stamps[0] + windowMs - t) / 1000));
        return { ok: false, remaining: 0, retryAfterSeconds };
      }
      stamps.push(t);
      hits.set(key, stamps);
      return { ok: true, remaining: max - stamps.length, retryAfterSeconds: 0 };
    },
  };
}

// One shared limiter per server process. Stored on globalThis so Next's dev
// hot-reloading does not reset the counters on every edit.
export function getSharedRateLimiter() {
  if (!globalThis.__doomRateLimiter) globalThis.__doomRateLimiter = createRateLimiter();
  return globalThis.__doomRateLimiter;
}

export function clientKey(headers) {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first;
  }
  return headers.get("x-real-ip") || "unknown";
}
