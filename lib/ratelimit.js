'use strict';

/** حد بسيط في الذاكرة لكل IP/مفتاح — كافي لسيرفر واحد. */
const buckets = new Map();

function hit(key, limit, windowMs) {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now > entry.reset) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return { ok: true, remaining: limit - 1, retryAfter: 0 };
  }
  if (entry.count >= limit) {
    return { ok: false, remaining: 0, retryAfter: Math.ceil((entry.reset - now) / 1000) };
  }
  entry.count += 1;
  return { ok: true, remaining: limit - entry.count, retryAfter: 0 };
}

function reset(key) {
  buckets.delete(key);
}

// تنظيف دوري بسيط
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k);
}, 60 * 1000).unref();

module.exports = { hit, reset };
