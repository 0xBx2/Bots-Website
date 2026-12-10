'use strict';

/**
 * إعدادات كل جلسة (كل رقم مربوط): البادئة، الأوامر المقفولة، العلامة المائية،
 * وطفي/شغّل حاجات زي anticall و pmblocker.
 *
 * بتتحفظ في data/prefs.json — مش بتتعمل commit، وبتبقى زي ما هي بعد أي restart.
 */

const fs = require('fs');
const path = require('path');
const { createWriter } = require('./atomicjson');

function dataDir() {
  const dbFile = process.env.DB_FILE || path.join(__dirname, '..', '..', 'data', 'haydra.db');
  return path.dirname(path.resolve(dbFile));
}

const FILE = process.env.PREFS_FILE || path.join(dataDir(), 'prefs.json');

const DEFAULTS = {
  prefix: null, // null = البادئة الافتراضية من البيئة
  disabled: [], // أوامر مقفولة في الجلسة دي
  watermark: '',
  anticall: false,
  pmblocker: false,
  afk: {}, // { "jid": "السبب" } — مش موجود يعني مش AFK
};

let cache = null;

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

/** إعدادات جلسة كاملة */
function get(sessionId) {
  const saved = load()[String(sessionId)] || {};
  return {
    ...DEFAULTS,
    ...saved,
    disabled: Array.isArray(saved.disabled) ? saved.disabled.slice() : [],
  };
}

function patch(sessionId, changes) {
  const db = load();
  db[String(sessionId)] = { ...get(sessionId), ...(changes || {}) };
  save();
  return get(sessionId);
}

/** قافل الأمر ده؟ */
function isDisabled(sessionId, name) {
  return get(sessionId).disabled.includes(String(name || '').toLowerCase());
}

/** بيقفل/بيفتح أمر */
function setDisabled(sessionId, name, off) {
  const clean = String(name || '').toLowerCase();
  const now = get(sessionId);
  const list = off ? now.disabled.filter((n) => n !== clean) : [...new Set([...now.disabled, clean])];
  return patch(sessionId, { disabled: list });
}

function resetCache() {
  writer.flush();
  cache = null;
}

/** بيمسح إعدادات جلسة خلاص (بعد حذف الرقم) — من الذاكرة ومن الملف */
function forget(sessionId) {
  const db = load();
  const key = String(sessionId || '');
  if (!key || !(key in db)) return false;
  delete db[key];
  save();
  return true;
}

module.exports = { FILE, DEFAULTS, get, patch, isDisabled, setDisabled, forget, resetCache };
