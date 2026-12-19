'use strict';

/**
 * كتم الأشخاص — الشخص المكسوم البوت بيتجاهل رسايله خالص (مفيش أي رد).
 *
 * نطاقين:
 *   global   المطوّر بيكتم رقم على كل الأرقام المربوطة في المنصة.
 *   session  أي يوزر بيكتم رقم على جلسته هو بس.
 *
 * بيتحفظ في data/mutes.json — مش بيتعملّه commit، وبيفضل بعد أي restart،
 * والجلسات اللي بتتربط بعد الكتم بتقرا نفس الملف فهي شايلة الكتم من أول لحظة.
 *
 * التخزين بالأرقام (digits) مش بالـ jid: الشخص ممكن يظهر بالرقم مرة وبالـ LID
 * مرة، فبنسجّل كل الأشكال اللي نعرفها وقت الكتم وبنسأل على كل أشكال المرسل.
 */

const fs = require('fs');
const path = require('path');
const { createWriter } = require('./atomicjson');
const { pnOf } = require('./group');

function dataDir() {
  const dbFile = process.env.DB_FILE || path.join(__dirname, '..', '..', 'data', 'haydra.db');
  return path.dirname(path.resolve(dbFile));
}

const FILE = process.env.MUTES_FILE || path.join(dataDir(), 'mutes.json');

// سقوف بسيطة عشان الملف ما يكبرش لوحده
const MAX_GLOBAL = 5000;
const MAX_PER_SESSION = 1000;

let cache = null;

/** رقم من أي شكل — كل اللي مش أرقام بيتشال */
function digitsOf(value) {
  return String(value || '').replace(/[^0-9]/g, '');
}

/** أشكال الشخص من أي مدخلات (jid أو رقم) */
function formsOf(values) {
  const out = [];
  for (const value of [].concat(values || [])) {
    const num = digitsOf(value);
    if (num && !out.includes(num)) out.push(num);
  }
  return out;
}

function load() {
  if (cache) return cache;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    cache = raw && typeof raw === 'object' ? raw : {};
  } catch {
    cache = {};
  }
  if (!Array.isArray(cache.global)) cache.global = [];
  if (!cache.sessions || typeof cache.sessions !== 'object' || Array.isArray(cache.sessions)) cache.sessions = {};
  return cache;
}

const writer = createWriter(() => FILE, () => load());

function save() {
  writer.schedule();
}

/** كل المكسومين على المنصة */
function listGlobal() {
  return load().global.slice();
}

/** المكسومين في جلسة واحدة */
function listFor(sessionId) {
  const list = load().sessions[String(sessionId || '')];
  return Array.isArray(list) ? list.slice() : [];
}

/**
 * كل أشكال الشخص اللي نعرفها: الرقم، والـLID بتاعه، وأي شكل جا في الرسالة.
 * الكتم والفك لازم يستخدموا نفس الدالة، وإلا الكتم يتسجّل بشكل والفك يدوّر بشكل تاني.
 */
async function formsFor(sock, jid) {
  const forms = formsOf(jid);
  let pn = '';
  try {
    pn = await pnOf(sock, [], jid);
  } catch {
    pn = '';
  }
  if (pn) forms.push(...formsOf(pn));
  try {
    const map = sock && sock.signalRepository && sock.signalRepository.lidMapping;
    const base = pn || jid;
    if (map && typeof map.getLIDForPN === 'function' && String(base).endsWith('@s.whatsapp.net')) {
      const lid = await map.getLIDForPN(base);
      if (lid) forms.push(...formsOf(lid));
    }
  } catch {
    /* مفيش ماب — بنكمل باللي عندنا */
  }
  return [...new Set(forms)];
}

/** الشخص ده مكسوم على الجلسة دي؟ (نطاق الجلسة + النطاق العام) */
function isMuted(sessionId, values) {
  const forms = formsOf(values);
  if (!forms.length) return false;
  const db = load();
  const wanted = new Set(forms);
  if (db.global.some((num) => wanted.has(num))) return true;
  const local = db.sessions[String(sessionId || '')];
  return Array.isArray(local) && local.some((num) => wanted.has(num));
}

/** بيضيف الأشكال لقايمة، بيرجّع عدد اللي اتضاف فعلاً */
function addTo(list, forms, cap) {
  let added = 0;
  for (const num of forms) {
    if (list.includes(num)) continue;
    if (list.length >= cap) break;
    list.push(num);
    added += 1;
  }
  return added;
}

function muteGlobal(values) {
  const db = load();
  const added = addTo(db.global, formsOf(values), MAX_GLOBAL);
  if (added) save();
  return added;
}

function unmuteGlobal(values) {
  const db = load();
  const wanted = new Set(formsOf(values));
  const before = db.global.length;
  db.global = db.global.filter((num) => !wanted.has(num));
  const removed = before - db.global.length;
  if (removed) save();
  return removed;
}

function muteIn(sessionId, values) {
  const id = String(sessionId || '');
  if (!id) return 0;
  const db = load();
  if (!Array.isArray(db.sessions[id])) db.sessions[id] = [];
  const added = addTo(db.sessions[id], formsOf(values), MAX_PER_SESSION);
  if (added) save();
  return added;
}

function unmuteIn(sessionId, values) {
  const id = String(sessionId || '');
  const db = load();
  const list = db.sessions[id];
  if (!Array.isArray(list)) return 0;
  const wanted = new Set(formsOf(values));
  const before = list.length;
  db.sessions[id] = list.filter((num) => !wanted.has(num));
  const removed = before - db.sessions[id].length;
  if (removed) save();
  return removed;
}

/** الجلسة اتشالت من المنصة: قايمتها بتتمسح معاها */
function forget(sessionId) {
  const id = String(sessionId || '');
  const db = load();
  if (!id || !(id in db.sessions)) return false;
  delete db.sessions[id];
  save();
  return true;
}

/** للاختبارات */
function resetCache() {
  writer.flush();
  cache = null;
}

module.exports = {
  FILE,
  digitsOf,
  formsOf,
  formsFor,
  isMuted,
  listGlobal,
  listFor,
  muteGlobal,
  unmuteGlobal,
  muteIn,
  unmuteIn,
  forget,
  resetCache,
};
