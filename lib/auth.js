'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { users } = require('./db');

const COOKIE_NAME = 'haydra_session';
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30; // 30 يوم

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SESSION_SECRET مطلوب في بيئة الإنتاج (16 حرف على الأقل)');
    }
    return 'dev-only-insecure-secret-change-me';
  }
  return s;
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
