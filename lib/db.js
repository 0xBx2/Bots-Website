'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

let db = null;

/**
 * يفتح قاعدة البيانات وينشئ الجداول لو مش موجودة.
 * SQLite محلي بالكامل — مفيش أي خدمة خارجية.
 */
function initDb(file) {
  const dir = path.dirname(path.resolve(file));
  fs.mkdirSync(dir, { recursive: true });

  db = new Database(path.resolve(file));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  // الموقع والبوت بيكتبوا في نفس الملف: بنستنى شوية بدل ما نرمي SQLITE_BUSY
  db.pragma('busy_timeout = 5000');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      name           TEXT    NOT NULL,
      email          TEXT    NOT NULL UNIQUE COLLATE NOCASE,
      password_hash  TEXT    NOT NULL,
      plan           TEXT    NOT NULL DEFAULT 'free',
      email_verified INTEGER NOT NULL DEFAULT 0,
      verify_token   TEXT,
      verify_expires INTEGER,
      reset_token    TEXT,
      reset_expires  INTEGER,
      created_at     INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wa_sessions (
      id            TEXT    PRIMARY KEY,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label         TEXT    NOT NULL,
      phone         TEXT    NOT NULL,
      status        TEXT    NOT NULL DEFAULT 'pending',
      pairing_code  TEXT,
      code_expires  INTEGER,
      last_error    TEXT,
      created_at    INTEGER NOT NULL,
      linked_at     INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON wa_sessions(user_id);

    CREATE TABLE IF NOT EXISTS audit_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER,
      action     TEXT    NOT NULL,
      meta       TEXT,
      ip         TEXT,
      created_at INTEGER NOT NULL
    );

    -- التوكنات الملغية بالخروج: بنسجّل الـjti بتاعها لحد ما تنتهي صلاحيتها
    CREATE TABLE IF NOT EXISTS revoked_sessions (
      jti        TEXT    PRIMARY KEY,
      user_id    INTEGER,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);

  // ترقية آمنة لقواعد قديمة: عمود الأدمن بيتضاف مرة واحدة
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!cols.includes('is_admin')) {
    db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
  }
  // لحظة "خروج من كل الأجهزة": أي توكن اتعمل قبلها باطل
  if (!cols.includes('sessions_valid_after')) {
    db.exec('ALTER TABLE users ADD COLUMN sessions_valid_after INTEGER NOT NULL DEFAULT 0');
  }
  // وقت الموافقة على الشروط وسياسة الخصوصية وقت التسجيل (فاضي للحسابات القديمة)
  if (!cols.includes('terms_accepted_at')) {
    db.exec('ALTER TABLE users ADD COLUMN terms_accepted_at INTEGER');
  }

  return db;
}

function getDb() {
  if (!db) throw new Error('قاعدة البيانات لم تُهيأ بعد — نادِ initDb أولاً');
  return db;
}

const now = () => Date.now();

/**
 * الجلسة اللي بتاخد مكان في خطة المستخدم: معلّقة أو مربوطة، أو كانت مربوطة
 * قبل كده (disconnected بعد ربط). كود مات من غير ما يتربط مش بياخد مكان،
 * وإلا محاولة فاشلة كانت تمنع ربط رقم تاني على الخطة المجانية.
 */
// اللي بياخد مكان في حد الخطة: pending، أو linked، أو كان متوصل وبقى مفصول.
// الجلسة المشالة (removed) ما بتتحسبش أبدًا — حتى لو كانت متوصلة قبل كده،
// وإلا الحذف ما يفضّيش المكان (ده اللي كان بيقفل الخطة المجانية على المستخدم).
const COUNTED = "(status != 'removed' AND (status IN ('pending', 'linked') OR linked_at IS NOT NULL))";

const users = {
  byEmail(email) {
    return getDb().prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim());
  },
  byId(id) {
    return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id);
  },
  create({ name, email, passwordHash, verifyToken, verifyExpires, termsAcceptedAt = null }) {
    const info = getDb()
      .prepare(
        `INSERT INTO users (name, email, password_hash, verify_token, verify_expires, terms_accepted_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(name, String(email).trim(), passwordHash, verifyToken, verifyExpires, termsAcceptedAt, now());
    return users.byId(info.lastInsertRowid);
  },
  markVerified(id) {
    getDb()
      .prepare('UPDATE users SET email_verified = 1, verify_token = NULL, verify_expires = NULL WHERE id = ?')
      .run(id);
  },
  setVerifyToken(id, token, expires) {
    getDb()
      .prepare('UPDATE users SET verify_token = ?, verify_expires = ? WHERE id = ?')
      .run(token, expires, id);
  },
  byVerifyToken(token) {
    return getDb().prepare('SELECT * FROM users WHERE verify_token = ?').get(token);
  },
  /** توكن استعادة كلمة السر: واحد في المرة، وكل طلب جديد بيلغي اللي قبله. */
  setResetToken(id, token, expires) {
    getDb()
      .prepare('UPDATE users SET reset_token = ?, reset_expires = ? WHERE id = ?')
      .run(token, expires, id);
  },
  byResetToken(token) {
    return getDb().prepare('SELECT * FROM users WHERE reset_token = ?').get(String(token));
  },
  /** بيحفظ كلمة السر الجديدة وبيشيل التوكن في نفس الخطوة — الرابط صالح لمرة واحدة. */
  setPassword(id, passwordHash) {
    getDb()
      .prepare('UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires = NULL WHERE id = ?')
      .run(passwordHash, id);
  },
  setPlan(id, plan) {
    getDb().prepare('UPDATE users SET plan = ? WHERE id = ?').run(plan, id);
  },
  setAdmin(id, isAdmin) {
    getDb().prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(isAdmin ? 1 : 0, id);
  },
  /**
   * حذف حساب بكل بياناته في معاملة واحدة: الجلسات (كل الصفوف حتى المحذوفة)،
   * التوكنات الملغية، وصف المستخدم نفسه. سجل التدقيق (audit_log) بيفضل كتاريخ.
   */
  removeWithData(id) {
    const db = getDb();
    return db.transaction((userId) => {
      db.prepare('DELETE FROM wa_sessions WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM revoked_sessions WHERE user_id = ?').run(userId);
      return db.prepare('DELETE FROM users WHERE id = ?').run(userId).changes;
    })(id);
  },
  /** كل توكن اتعمل قبل الثانية دي بيبقى باطل (خروج من كل الأجهزة). */
  setSessionsValidAfter(id, seconds) {
    getDb()
      .prepare('UPDATE users SET sessions_valid_after = ? WHERE id = ?')
      .run(Number(seconds) || 0, id);
  },
  listAll() {
    return getDb()
      .prepare(
        `SELECT u.id, u.name, u.email, u.plan, u.email_verified, u.is_admin, u.created_at,
                (SELECT COUNT(*) FROM wa_sessions s WHERE s.user_id = u.id AND s.status != 'removed') AS session_count,
                (SELECT COUNT(*) FROM wa_sessions s WHERE s.user_id = u.id AND s.status = 'linked') AS linked_count
         FROM users u ORDER BY u.created_at DESC`
      )
      .all();
  },
  counts() {
    return getDb()
      .prepare(
        `SELECT (SELECT COUNT(*) FROM users) AS users,
                (SELECT COUNT(*) FROM users WHERE is_admin = 1) AS admins,
                (SELECT COUNT(*) FROM wa_sessions WHERE status != 'removed') AS sessions,
                (SELECT COUNT(*) FROM wa_sessions WHERE status = 'linked') AS linked`
      )
      .get();
  },
};

const sessions = {
  listForUser(userId) {
    return getDb()
      .prepare('SELECT * FROM wa_sessions WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId);
  },
  byId(id) {
    return getDb().prepare('SELECT * FROM wa_sessions WHERE id = ?').get(id);
  },
  countActive(userId) {
    return getDb()
      .prepare(`SELECT COUNT(*) AS n FROM wa_sessions WHERE user_id = ? AND ${COUNTED}`)
      .get(userId).n;
  },
  create({ id, userId, label, phone }) {
    getDb()
      .prepare(
        `INSERT INTO wa_sessions (id, user_id, label, phone, status, created_at)
         VALUES (?, ?, ?, ?, 'pending', ?)`
      )
      .run(id, userId, label, phone, now());
    return sessions.byId(id);
  },
  /** نفس create، لكن فحص حد الخطة وتكرار الرقم في نفس المعاملة — عشان طلبين متزامنين ما يعدّوش الحد ولا يعملوا جلستين لنفس الرقم. */
  createWithinLimit({ id, userId, label, phone, max }) {
    const db = getDb();
    const run = db.transaction(() => {
      const same = db
        .prepare("SELECT id FROM wa_sessions WHERE user_id = ? AND phone = ? AND status != 'removed' LIMIT 1")
        .get(userId, phone);
      if (same) return { ok: false, reason: 'duplicate' };
      const used = db
        .prepare(`SELECT COUNT(*) AS n FROM wa_sessions WHERE user_id = ? AND ${COUNTED}`)
        .get(userId).n;
      if (used >= max) return { ok: false, reason: 'limit' };
      db.prepare(
        `INSERT INTO wa_sessions (id, user_id, label, phone, status, created_at)
         VALUES (?, ?, ?, ?, 'pending', ?)`
      ).run(id, userId, label, phone, now());
      return { ok: true, session: sessions.byId(id) };
    });
    return run();
  },
  setCode(id, code, expires) {
    getDb()
      .prepare("UPDATE wa_sessions SET pairing_code = ?, code_expires = ?, status = 'pending', last_error = NULL WHERE id = ?")
      .run(code, expires, id);
  },
  setStatus(id, status, error = null) {
    if (status === 'linked') {
      getDb()
        .prepare(
          "UPDATE wa_sessions SET status = 'linked', linked_at = ?, last_error = NULL, pairing_code = NULL WHERE id = ? AND status != 'removed'"
        )
        .run(now(), id);
    } else {
      // جلسة اتشالت ما ترجعش للحياة لو حدث إغلاق سوكيت قديم وصل بعد الحذف
      getDb()
        .prepare("UPDATE wa_sessions SET status = ?, last_error = ? WHERE id = ? AND status != 'removed'")
        .run(status, error, id);
    }
  },
  remove(id) {
    getDb().prepare("UPDATE wa_sessions SET status = 'removed' WHERE id = ?").run(id);
  },
  /** كل الجلسات الحيّة على المنصة مع صاحبها — لصفحة الإدارة. */
  listAll() {
    return getDb()
      .prepare(
        `SELECT s.id, s.phone, s.label, s.status, s.linked_at, s.created_at, s.last_error,
                u.id AS user_id, u.email AS user_email, u.name AS user_name
           FROM wa_sessions s
           JOIN users u ON u.id = s.user_id
          WHERE s.status != 'removed'
          ORDER BY s.created_at DESC`
      )
      .all();
  },
};

/**
 * التوكنات اللي اتلغت بالخروج. بنحتفظ بالـjti لحد ما التوكن ينتهي أصلاً،
 * وبعدها بنمسحه عشان الجدول ما يكبرش.
 */
const revokedTokens = {
  add(jti, userId, expiresAt) {
    if (!jti) return;
    const db = getDb();
    db.prepare(
      'INSERT OR IGNORE INTO revoked_sessions (jti, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    ).run(jti, userId || null, Number(expiresAt) || 0, now());
    db.prepare('DELETE FROM revoked_sessions WHERE expires_at < ?').run(now());
  },
  has(jti) {
    if (!jti) return false;
    return Boolean(getDb().prepare('SELECT 1 FROM revoked_sessions WHERE jti = ?').get(jti));
  },
};

const audit = {
  add({ userId = null, action, meta = null, ip = null }) {
    getDb()
      .prepare('INSERT INTO audit_log (user_id, action, meta, ip, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(userId, action, meta, ip, now());
  },
};

module.exports = { initDb, getDb, users, sessions, revokedTokens, audit };
