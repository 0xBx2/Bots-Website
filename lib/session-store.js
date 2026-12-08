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

const path = require('path');
const { getDb } = require('./db');

function sessionsDir() {
  return process.env.SESSIONS_DIR || path.join(__dirname, '..', 'sessions');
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

module.exports = { listLinked, listAll, sessionDir, sessionsDir, markDisconnected };
