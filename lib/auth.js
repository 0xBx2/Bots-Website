'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { users } = require('./db');

const COOKIE_NAME = 'haydra_session';
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30; // 30 يوم

// أقل طول مقبول للسر. أقصر من كده بيتعامل كأنه مش موجود.
const SECRET_MIN = 16;
// مكان السر المولّد: برة الريبو، وبيتقرا في كل تشغيل عشان الجلسات ما تقعش مع كل restart.
const SECRET_FILE = process.env.SESSION_SECRET_FILE || path.join(os.homedir(), '.haydra', 'session-secret');

let cachedSecret = null;

/**
 * سر توقيع الجلسات.
 * - SESSION_SECRET لو موجود وطوله كفاية: بنستخدمه زي ما هو.
 * - غير كده: بنولّد سر عشوائي (32 بايت) وبنحفظه في ملف 0600 برة الريبو،
 *   وبنستخدم نفس الملف في كل تشغيل. مفيش أي سر ثابت في الكود تاني.
 */
function ensureSecret() {
  if (cachedSecret) return cachedSecret;

  const fromEnv = String(process.env.SESSION_SECRET || '').trim();
  if (fromEnv.length >= SECRET_MIN) {
    cachedSecret = fromEnv;
    return cachedSecret;
  }
  if (fromEnv) {
    console.warn(`[auth] SESSION_SECRET قصير (${fromEnv.length} حرف، الحد ${SECRET_MIN}) — مش هستخدمه`);
  }

  const dir = path.dirname(SECRET_FILE);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  // سر محفوظ من تشغيل سابق: نستخدمه زي ما هو، ونتأكد إن صلاحيته 0600.
  try {
    const saved = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (saved.length >= SECRET_MIN) {
      try {
        fs.chmodSync(SECRET_FILE, 0o600);
      } catch {
        /* مش قادر أضبط الصلاحية: مش هنوقف السيرفر عشان كده */
      }
      cachedSecret = saved;
      console.log(`[auth] بستخدم سر الجلسات المحفوظ في ${SECRET_FILE}`);
      return cachedSecret;
    }
    console.warn(`[auth] الملف ${SECRET_FILE} مش فيه سر صالح — هكتب واحد جديد`);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn(`[auth] مش قادر أقرا ${SECRET_FILE}: ${err.message}`);
    }
  }

  const created = crypto.randomBytes(32).toString('hex');
  try {
    // wx = إنشاء فقط لو مش موجود، والصلاحية 0600 من أول لحظة
    const fd = fs.openSync(SECRET_FILE, 'wx', 0o600);
    fs.writeSync(fd, created + '\n');
    fs.closeSync(fd);
  } catch (err) {
    if (err.code === 'EEXIST') {
      // عملية تانية (البوت مثلًا) سبقتنا: نقرا اللي كتبته
      const other = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (other.length >= SECRET_MIN) {
        cachedSecret = other;
        return cachedSecret;
      }
    }
    throw new Error(`مش قادر أحفظ سر الجلسات في ${SECRET_FILE}: ${err.message}`);
  }

  cachedSecret = created;
  console.log(`[auth] SESSION_SECRET مش متظبط — اتولّد سر عشوائي جديد (64 حرف) واتحفظ في ${SECRET_FILE} بصلاحية 0600`);
  return cachedSecret;
}

function secret() {
  return ensureSecret();
}

async function hashPassword(plain) {
  return bcrypt.hash(plain, 10);
}

async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

function signSession(user) {
  return jwt.sign({ uid: user.id }, secret(), { expiresIn: '30d' });
}

function setSessionCookie(res, user) {
  res.cookie(COOKIE_NAME, signSession(user), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: MAX_AGE_MS,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

function readUserFromRequest(req) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, secret());
    const user = users.byId(payload.uid);
    if (!user) return null;
    return publicUser(user);
  } catch {
    return null;
  }
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    plan: row.plan,
    isAdmin: !!row.is_admin,
    verified: !!row.email_verified,
    createdAt: row.created_at,
  };
}

/** يربط المستخدم الحالي بالطلب لو الكوكي موجود. */
function attachUser(req, res, next) {
  req.user = readUserFromRequest(req);
  res.locals.user = req.user;
  next();
}

/** يمنع الوصول لو المستخدم مش مسجل دخول. */
/** مسار داخلي آمن لإعادة التوجيه بعد الدخول، وإلا الافتراضي. */
function safeNext(value, fallback = '/dashboard') {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw.startsWith('/')) return fallback;
  // //evil.com و /\evil.com و أي سكيم كامل بيطلعوا برة الموقع
  if (raw.startsWith('//') || raw.includes('\\') || raw.includes('://')) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;
  return raw;
}

function requireAuth(req, res, next) {
  if (!req.user) {
    // جوه راوتر متثبت على /api، req.path بيبقى من غير البادئة — originalUrl فيها
    if (req.originalUrl.startsWith('/api/')) {
      return res.status(401).json({ error: 'لازم تسجل دخول الأول', code: 'auth' });
    }
    return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  }
  next();
}

module.exports = {
  COOKIE_NAME,
  SECRET_FILE,
  ensureSecret,
  hashPassword,
  verifyPassword,
  setSessionCookie,
  clearSessionCookie,
  readUserFromRequest,
  attachUser,
  requireAuth,
  safeNext,
  publicUser,
};
