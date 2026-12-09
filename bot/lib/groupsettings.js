'use strict';

/**
 * إعدادات الجروبات — كلها في data/groupsettings.json
 *
 * الملف جوه data/ فمش بيتعملّه commit وبيفضل بعد أي رفع جديد للملفات.
 * كل جروب ليه إعداداته لوحده، والافتراضي إن كل حاجة مقفولة.
 */

const fs = require('fs');
const path = require('path');

/** مجلد data اللي فيه قاعدة البيانات */
function dataDir() {
  const dbFile = process.env.DB_FILE || path.join(__dirname, '..', '..', 'data', 'haydra.db');
  return path.dirname(path.resolve(dbFile));
}

const FILE = process.env.GROUP_SETTINGS_FILE || path.join(dataDir(), 'groupsettings.json');

// الافتراضي: كل الحراس مقفولين، والتحذير بيتحوّل لطرد بعد ٣
const DEFAULTS = {
  antilink: false,
  antidelete: false,
  anticontact: false,
  filter: false,
  mute: false,
  warn: false,
  antitag: false,
  antibot: false,
  tagnotadmin: false,
  banned: [],
  words: [],
  warnLimit: 3,
  warns: {},
};

let cache = null;

function load() {
  if (cache) return cache;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    cache = raw && typeof raw === 'object' && raw.groups && typeof raw.groups === 'object' ? raw : { groups: {} };
  } catch {
    cache = { groups: {} };
  }
  return cache;
}

function save() {
  const db = load();
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2) + '\n');
  fs.renameSync(tmp, FILE);
}

/** إعدادات جروب كاملة (الافتراضي + اللي متحفظ) */
function get(jid) {
  const saved = (load().groups[String(jid)] || {});
  return {
    ...DEFAULTS,
    ...saved,
    words: Array.isArray(saved.words) ? saved.words.slice() : [],
    banned: Array.isArray(saved.banned) ? saved.banned.slice() : [],
    warns: { ...(saved.warns || {}) },
  };
}

/** بيغيّر جزء من الإعداد ويرجّع الإعداد الجديد */
function patch(jid, changes) {
  const db = load();
  db.groups[String(jid)] = { ...get(jid), ...(changes || {}) };
  save();
  return get(jid);
}

/** كلمة ممنوعة جديدة — من غير تكرار وبحروف صغيرة */
function addWord(jid, word) {
  const clean = String(word || '').trim().toLowerCase();
  if (!clean) return null;
  const s = get(jid);
  if (s.words.includes(clean)) return s;
  return patch(jid, { words: [...s.words, clean].slice(0, 200) });
}

function delWord(jid, word) {
  const clean = String(word || '').trim().toLowerCase();
  const s = get(jid);
  return patch(jid, { words: s.words.filter((w) => w !== clean) });
}

/** بيزوّد تحذير لعضو ويرجّع العدد الجديد */
function addWarn(jid, user) {
  const s = get(jid);
  const key = String(user || '');
  if (!key) return 0;
  const warns = { ...s.warns, [key]: (Number(s.warns[key]) || 0) + 1 };
  patch(jid, { warns });
  return warns[key];
}

function resetWarn(jid, user) {
  const s = get(jid);
  const warns = { ...s.warns };
  delete warns[String(user || '')];
  return patch(jid, { warns });
}

/** بيحظر عضو (بالرقم) — رسايله بتتشال من الجروب */
function ban(jid, user) {
  const clean = String(user || '').replace(/[^0-9]/g, '');
  if (!clean) return get(jid);
  const s = get(jid);
  if (s.banned.includes(clean)) return s;
  return patch(jid, { banned: [...s.banned, clean].slice(0, 500) });
}

function unban(jid, user) {
  const clean = String(user || '').replace(/[^0-9]/g, '');
  const s = get(jid);
  return patch(jid, { banned: s.banned.filter((b) => b !== clean) });
}

function resetAllWarns(jid) {
  return patch(jid, { warns: {} });
}

/** للاختبارات: بيمسح الكاش عشان الملف يتقرا من جديد */
function resetCache() {
  cache = null;
}

module.exports = {
  FILE,
  DEFAULTS,
  get,
  patch,
  addWord,
  delWord,
  addWarn,
  ban,
  unban,
  resetWarn,
  resetAllWarns,
  resetCache,
};
