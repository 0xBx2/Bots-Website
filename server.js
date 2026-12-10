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
const seoRouter = require('./routes/seo');
const seo = require('./lib/seo');
const config = require('./lib/config');

// أي ملف بيكتبه السيرفر (قاعدة البيانات، ملفات الجلسات، سر الجلسات) بيتعمل
// بصلاحية 600 والمجلدات 700 افتراضيًا، بدل 644/755.
process.umask(0o077);

const PORT = Number(process.env.PORT || 3000);
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const MOCK = String(process.env.WHATSAPP_MOCK || '') === '1';

initDb(process.env.DB_FILE || path.join(__dirname, 'data', 'haydra.db'));

const db = require('./lib/db');

// سر الجلسات بيتحل قبل أي طلب: لو SESSION_SECRET مش متظبط (أو قصير) بيتولّد سر
// عشوائي ويتحفظ في ملف 0600 برة الريبو، واللوج بيقول مكانه. مفيش سر ثابت في الكود.
auth.ensureSecret();

// تحذير واضح في وضع التطوير الصريح: الحاجات اللي بتتفتح في الوضع ده بس.
if (config.isDev()) {
  console.warn('');
  console.warn('  تحذير: NODE_ENV=development — الوضع ده مفتوح:');
  console.warn('    - كوكي الجلسة من غير Secure لو الطلب مش https');
  if (String(process.env.DEMO_LOGIN || '') === '1') {
    console.warn('    - DEMO_LOGIN=1: أي زائر بيدخل /pair و/dashboard بحساب العرض من غير كلمة سر');
  }
  console.warn('    - رابط التفعيل بيرجع في رد التسجيل (devLink) بدل ما يتبعت بريد بس');
  console.warn('    - scripts/seed.js مسموح (بيعمل حسابات بكلمة سر عشوائية بتتطبع مرة واحدة)');
  console.warn('  للإنتاج: NODE_ENV=production و SESSION_SECRET قوي في .env');
  console.warn('');
} else if (!config.isProduction()) {
  console.warn('');
  console.warn(`  تنبيه: NODE_ENV = ${process.env.NODE_ENV || 'مش متظبط'} — مش development ولا production.`);
  console.warn('  الحاجات الحساسة (devLink، الدخول التجريبي، seed) مقفولة زي الإنتاج،');
  console.warn('  وكوكي الجلسة بتاخد Secure بس لو الطلب نفسه https. الأفضل تحدد NODE_ENV صراحة.');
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

// trust proxy بيتفعّل بس لو انت ظابطه بنفسك في .env، لأن أي حد يقدر يبعت
// X-Forwarded-For بنفسه ويلف على حدود المحاولات لو إحنا واثقين فيه على العمى.
// من غير TRUST_PROXY بنستخدم عنوان السوكيت الحقيقي (req.ip).
const TRUST_PROXY = String(process.env.TRUST_PROXY || '').trim();
if (TRUST_PROXY) {
  app.set('trust proxy', /^\d+$/.test(TRUST_PROXY) ? Number(TRUST_PROXY) : TRUST_PROXY);
}

// CSP: كل حاجة من نفس الموقع (خطوط، صور، سكربتات). مفيش أي مصدر خارجي،
// ومفيش inline script بعد ما نقلناه لـpublic/js/boot.js.
const CSP = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "connect-src 'self'",
].join('; ');

// هيدرات أمان على كل رد. HSTS بيتحط بس لو الطلب نفسه وصل على https.
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
});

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

// أصل الموقع ولينك canonical لكل صفحة، بيتحسبوا مرة واحدة هنا من BASE_URL
app.use((req, res, next) => {
  res.locals.origin = seo.origin(req);
  res.locals.canonical = seo.canonicalFor(req);
  next();
});

// دخول تجريبي للعرض فقط: لازم DEMO_LOGIN=1 و NODE_ENV=development صراحة.
// أي وضع تاني (production أو NODE_ENV مش متظبط) الباب ده مقفول.
if (String(process.env.DEMO_LOGIN || '') === '1' && config.isDev()) {
  app.use((req, res, next) => {
    if (req.user) return next();
    const demo = users.byEmail(process.env.DEMO_EMAIL || 'demo@haydra.local');
    if (!demo) return next();
    if (!['/pair', '/dashboard'].includes(req.path)) return next();
    auth.setSessionCookie(req, res, demo);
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

// خطأ متزامن ما اتلقطش (جوّه حدث في البوت مثلًا) بيتسجل والبوت يكمّل بدل ما
// يقفل على كل الأرقام. لو اتكرر كتير في دقيقة (حالة عالقة) بنقفل عشان البانل يعيد التشغيل.
const crashTimes = [];
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err && err.stack ? err.stack : err);
  try {
    errlog.add('uncaughtException', (err && err.message) || err);
  } catch {
    /* سجل الأخطاء نفسه فشل */
  }
  const now = Date.now();
  crashTimes.push(now);
  while (crashTimes.length && now - crashTimes[0] > 60 * 1000) crashTimes.shift();
  if (crashTimes.length >= 10) {
    console.error('[uncaughtException] 10 أخطاء في دقيقة — بقفل عشان يتعاد التشغيل');
    process.exit(1);
  }
});

const ctx = { manager, baseUrl: BASE_URL, isMock: () => manager.mock, mockReason: () => manager.mockReason };

app.use('/api', apiRouter(ctx));
// robots.txt و sitemap.xml وملف تحقق Search Console قبل راوتر الصفحات
const pages = pagesRouter(ctx);
app.use(seoRouter({ pages }));
app.use('/', pages);

app.use((err, req, res, next) => {
  const status = Number(err && (err.status || err.statusCode)) || 500;
  // أخطاء العميل (زي JSON مكسور) بترد بحالة 400 من غير ما تتسجل في سجل أخطاء
  // السيرفر، فمش بتزحم /admin ومش بتلبّس الخطأ لبس خطأ سيرفر.
  const clientError = status >= 400 && status < 500;
  if (!clientError) {
    console.error('[error]', err);
    errlog.add(req.method + ' ' + req.originalUrl, (err && err.message) || err);
  }
  const message = clientError ? 'الطلب مش صحيح' : 'خطأ في السيرفر';
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(clientError ? status : 500).json({ error: message });
  }
  res.status(clientError ? status : 500).type('text').send(message);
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
    console.log(
      `  trust proxy: ${TRUST_PROXY || 'مقفول (بنستخدم عنوان السوكيت)'}` +
        (TRUST_PROXY ? '' : ' — لو السيرفر ورا nginx/كلاودفلير اضبط TRUST_PROXY=1')
    );
    console.log('');
  });
});

module.exports = app;
