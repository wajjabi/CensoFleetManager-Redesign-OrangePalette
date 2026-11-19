// Fixed-window in-memory limiter. Good enough for a single instance; use Redis if you scale out.
export function createLimiter({windowMs, max}) {
  const hits = new Map();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.reset <= now) hits.delete(key);
  }, windowMs);
  sweep.unref?.();
  return {
    hit(key) {
      const now = Date.now();
      let entry = hits.get(key);
      if (!entry || entry.reset <= now) {
        entry = {count: 0, reset: now + windowMs};
        hits.set(key, entry);
      }
      entry.count += 1;
      return {allowed: entry.count <= max, retryAfter: Math.ceil((entry.reset - now) / 1000)};
    },
  };
}

export const clientIp = c =>
  (c.req.header('x-forwarded-for') || '').split(',')[0].trim() || c.req.header('x-real-ip') || 'unknown';
