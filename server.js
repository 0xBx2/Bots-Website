'use strict';

require('dotenv').config();

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const { initDb, users } = require('./lib/db');
const auth = require('./lib/auth');
const { WhatsAppManager } = require('./lib/whatsapp');
const sessionStatus = require('./lib/session-status');
const errlog = require('./lib/errlog');
const pagesRouter = require('./routes/pages');
const apiRouter = require('./routes/api');

const PORT = Number(process.env.PORT || 3000);
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const MOCK = String(process.env.WHATSAPP_MOCK || '') === '1';

initDb(process.env.DB_FILE || path.join(__dirname, 'data', 'haydra.db'));

const db = require('./lib/db');

// سر الجلسات بيتحل قبل أي طلب: لو SESSION_SECRET مش متظبط (أو قصير) بيتولّد سر
// عشوائي ويتحفظ في ملف 0600 برة الريبو، واللوج بيقول مكانه. مفيش سر ثابت في الكود.
auth.ensureSecret();

// تحذير واضح في وضع مش production: الحاجات اللي بتبقى مفتوحة في الوضع ده.
if (process.env.NODE_ENV !== 'production') {
  console.warn('');
  console.warn(`  تحذير: NODE_ENV = ${process.env.NODE_ENV || 'مش متظبط'} (مش production) — الوضع ده مفتوح:`);
  console.warn('    - كوكي الجلسة من غير Secure، فبيسافر على HTTP مكشوف');
  if (String(process.env.DEMO_LOGIN || '') === '1') {
    console.warn('    - DEMO_LOGIN=1: أي زائر بيدخل /pair و/dashboard بحساب العرض من غير كلمة سر');
  }
  console.warn('    - رابط التفعيل بيرجع في رد التسجيل (devLink) بدل ما يتبعت بريد بس');
  console.warn('    - scripts/seed.js مسموح، وبيعمل حساب بكلمة سر معروفة');
  console.warn('  للإنتاج: NODE_ENV=production و SESSION_SECRET قوي في .env');
  console.warn('');
}

const manager = new WhatsAppManager({
  dir: process.env.SESSIONS_DIR || path.join(__dirname, 'sessions'),
  mock: MOCK,
  autoLinkSeconds: Number(process.env.MOCK_AUTOLINK_SECONDS || 0),
});

manager.on('linked', ({ sessionId }) => {
  db.sessions.setStatus(sessionId, 'linked');
  const row = db.sessions.byId(sessionId);
  sessionStatus.markConnected(sessionId, row ? row.phone : null);
  console.log('[wa] الجلسة اتصلت:', sessionId);
});

// واتساب رفض الكود الثابت: الاقتران اتعاد بكود عشوائي — بنحدّث الجلسة عشان
// الصفحة توري الكود الجديد بدل ما المستخدم يفضل يكتب كود مرفوض.
manager.on('recode', ({ sessionId, code, expiresAt, reason }) => {
  db.sessions.setCode(sessionId, code, expiresAt);
  db.audit.add({ action: 'pair_code_fallback', meta: reason || null });
  console.log('[wa] كود اقتران جديد بعد رفض الكود الثابت:', sessionId);
});

manager.on('closed', ({ sessionId, loggedOut, reason }) => {
  db.sessions.setStatus(sessionId, loggedOut ? 'removed' : 'disconnected', reason);
  sessionStatus.markDisconnected(sessionId, reason || null);
  console.log('[wa] الجلسة اتقفلت:', sessionId, reason);
});

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));
app.use(cookieParser());
app.use(
  express.static(path.join(__dirname, 'public'), {
    // ساعة بدل 7 أيام: أي تحديث للملفات يوصل للمتصفح بسرعة، ومش بنضرب الكاش خالص
    maxAge: process.env.NODE_ENV === 'production' ? 60 * 60 * 1000 : 0,
    etag: true,
    index: false,
  })
);
app.use(auth.attachUser);

// دخول تجريبي للعرض فقط: DEMO_LOGIN=1 يفتح حساب العرض من غير كلمة سر (مرفوض في الإنتاج).
if (String(process.env.DEMO_LOGIN || '') === '1' && process.env.NODE_ENV !== 'production') {
  app.use((req, res, next) => {
    if (req.user) return next();
    const demo = users.byEmail(process.env.DEMO_EMAIL || 'demo@haydra.local');
    if (!demo) return next();
    if (!['/pair', '/dashboard'].includes(req.path)) return next();
    auth.setSessionCookie(res, demo);
    req.user = auth.publicUser(demo);
    res.locals.user = req.user;
    next();
  });
}

// أي رفض Promise ما اتلقطش بيتسجل بدل ما يوقّع العملية كلها
process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection]', err && err.stack ? err.stack : err);
  errlog.add('unhandledRejection', (err && err.message) || err);
});

const ctx = { manager, baseUrl: BASE_URL, isMock: () => manager.mock, mockReason: () => manager.mockReason };

app.use('/api', apiRouter(ctx));
app.use('/', pagesRouter(ctx));

app.use((err, req, res, next) => {
  console.error('[error]', err);
  // نفس الخطأ بيتسجل في الذاكرة عشان يظهر في /admin
  errlog.add(req.method + ' ' + req.originalUrl, (err && err.message) || err);
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(500).json({ error: 'خطأ في السيرفر' });
  }
  res.status(500).type('text').send('خطأ في السيرفر');
});

// نحمّل مكتبة واتساب قبل ما نفتح البورت، عشان سطر الوضع في اللوج
// وشريط "وضع تجريبي" يعكسوا الحقيقة من أول لحظة (بس من غير ما نعلّق السيرفر).
Promise.race([manager.load().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1500))]).then(() => {
  app.listen(PORT, () => {
    const mode = manager.mockReason === 'env'
      ? 'تجريبي (WHATSAPP_MOCK=1)'
      : manager.mockReason === 'lib'
        ? 'تجريبي — مكتبة haydraxbaileys مش متاحة'
        : 'حقيقي عبر haydraxbaileys';
    console.log('\n  HAYDRA  ·  منصة حَيدرة');
    console.log(`  http://localhost:${PORT}`);
    console.log(`  وضع واتساب: ${mode}`);
    if (!process.env.SMTP_HOST) console.log('  البريد: غير مضبوط — روابط التفعيل هتتطبع في التيرمنال');
    console.log('');
  });
});

module.exports = app;
