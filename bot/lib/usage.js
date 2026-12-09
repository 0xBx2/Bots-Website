'use strict';

/**
 * عدّاد استخدام يومي لكل جلسة (زي عدد التنزيلات في اليوم).
 * بيتحفظ في data/usage.json — مش بيتعملّه commit، وبيتصفّر لوحده كل يوم.
 */

const fs = require('fs');
const path = require('path');
const { createWriter } = require('./atomicjson');

function dataDir() {
  const dbFile = process.env.DB_FILE || path.join(__dirname, '..', '..', 'data', 'haydra.db');
  return path.dirname(path.resolve(dbFile));
}

const FILE = process.env.USAGE_FILE || path.join(dataDir(), 'usage.json');

let cache = null;

function today() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function load() {
  if (cache) return cache;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    cache = raw && typeof raw === 'object' ? raw : {};
  } catch {
    cache = {};
  }
  return cache;
}

const writer = createWriter(() => FILE, () => load());

/** الكتابة مؤجلة ثانية ومجمّعة (atomicjson) — الذاكرة هي المصدر دايمًا */
function save() {
  writer.schedule();
}

function keyOf(sessionId, name) {
  return `${today()}|${sessionId}|${name}`;
}

/** كام مرة استخدمها النهارده */
function used(sessionId, name) {
  return Number(load()[keyOf(sessionId, name)] || 0);
}

/** هل لسه مسموح؟ (limit = Infinity أو undefined يعني مفيش حد) */
function check(sessionId, name, limit) {
  const count = used(sessionId, name);
  const cap = limit === undefined || limit === null ? Infinity : Number(limit);
  return { allowed: !(Number.isFinite(cap) && count >= cap), used: count, limit: cap };
}

/** بيزوّد العدّاد مرة */
function bump(sessionId, name) {
  const db = load();
  const key = keyOf(sessionId, name);
  db[key] = Number(db[key] || 0) + 1;
  // بنمسح أي يوم قديم عشان الملف ما يكبرش
  const day = today();
  for (const k of Object.keys(db)) {
    if (!k.startsWith(day + '|')) delete db[k];
  }
  save();
  return db[key];
}

/** للاختبارات */
function resetCache() {
  writer.flush();
  cache = null;
}

module.exports = { FILE, used, check, bump, resetCache, today };
