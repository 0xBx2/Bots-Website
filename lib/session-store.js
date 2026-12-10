'use strict';

/**
 * واجهة صغيرة لأي بوت عايز يشتغل على جلسات المنصة.
 * بيقرأ من نفس قاعدة البيانات (data/haydra.db) ونفس مجلد الجلسات (sessions/).
 *
 * مثال:
 *   const { listLinked, sessionDir } = require('./lib/session-store');
 *   for (const session of listLinked()) {
 *     const { state, saveCreds } = await useMultiFileAuthState(sessionDir(session.id));
 *     ...
 *   }
 */

const fs = require('fs');
const path = require('path');
const { getDb } = require('./db');

function sessionsDir() {
  return process.env.SESSIONS_DIR || path.join(__dirname, '..', 'sessions');
}

/** مجلد البيانات اللي فيه قاعدة البيانات وملفات الحالة (prefs، usage، …) */
function dataDir() {
  const dbFile = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'haydra.db');
  return path.dirname(path.resolve(dbFile));
}

/** كل الأرقام المتصلة دلوقتي في المنصة. */
function listLinked() {
  return getDb()
    .prepare("SELECT id, label, phone, linked_at FROM wa_sessions WHERE status = 'linked' ORDER BY created_at ASC")
    .all();
}

/** كل الجلسات (بأي حالة) — مفيدة لو عايز تعرف مين اتقفل. */
function listAll() {
  return getDb()
    .prepare('SELECT id, label, phone, status, linked_at FROM wa_sessions ORDER BY created_at ASC')
    .all();
}

/** مسار ملفات اعتماد جلسة معيّنة. */
function sessionDir(id) {
  return path.join(sessionsDir(), id);
}

/** يعلّم الجلسة إنها اتقفلت (مثلًا لما واتساب يفصل الجهاز). */
function markDisconnected(id, reason = null) {
  getDb()
    .prepare("UPDATE wa_sessions SET status = 'disconnected', last_error = ? WHERE id = ?")
    .run(reason, id);
}

/** ملفات الحالة اللي بتتخزن فيها مفاتيح لكل جلسة */
const PURGE_FILES = ['prefs.json', 'usage.json', 'sound-stickers.json'];

/**
 * بيمسح كل حاجة بتاعة جلسة واحدة من مكان واحد: مجلد الجلسة (ملفات الاعتماد
 * والهوية والإعداد والحالة)، وأي مفتاح ليها في ملفات الحالة (prefs، usage،
 * استيكرات الصوت). بيرجّع قائمة باللي اتمسح للوج.
 *
 * مهم: ميديا «مشاهدة مرة واحدة» في data/viewonce/<id> **مش** بتتمسح — صاحب
 * الموقع عايزها تفضل على الديسك حتى لو الرقم اتشال.
 */
function purgeSessionData(sessionId, sessionsRoot) {
  const id = String(sessionId || '');
  const removed = [];
  if (!id) return removed;
  const root = sessionsRoot || sessionsDir();

  try {
    fs.rmSync(path.join(root, id), { recursive: true, force: true });
    removed.push(`sessions/${id}`);
  } catch (err) {
    console.error('[purge] مش قادر أمسح مجلد الجلسة', id, err && err.message ? err.message : err);
  }

  for (const name of PURGE_FILES) {
    const file = path.join(dataDir(), name);
    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      continue; // مفيش ملف أو مش JSON — مش مشكلة
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
    let touched = 0;
    for (const key of Object.keys(data)) {
      // المفاتيح بتتخزن كـ "<الجلسة>" أو "<حاجة>|<الجلسة>|<حاجة>"
      if (String(key).split('|').includes(id)) {
        delete data[key];
        touched += 1;
      }
    }
    if (!touched) continue;
    try {
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
      fs.renameSync(tmp, file);
      removed.push(`${name} (${touched})`);
    } catch (err) {
      console.error('[purge] مش قادر أعدّل', name, err && err.message ? err.message : err);
    }
  }

  return removed;
}

module.exports = { listLinked, listAll, sessionDir, sessionsDir, dataDir, markDisconnected, purgeSessionData };
