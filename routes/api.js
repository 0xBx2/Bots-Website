'use strict';

const crypto = require('crypto');
const express = require('express');
const db = require('../lib/db');
const auth = require('../lib/auth');
const plans = require('../lib/plans');
const ratelimit = require('../lib/ratelimit');
const mailer = require('../lib/mailer');
const { normalizePhone, isValidPhone, CODE_TTL_MS } = require('../lib/whatsapp');
const sessionStatus = require('../lib/session-status');
const config = require('../lib/config');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const VERIFY_TTL_MS = 1000 * 60 * 60 * 24; // 24 ساعة
const RESET_TTL_MS = 1000 * 60 * 60; // ساعة واحدة لرابط استعادة كلمة السر
// رد واحد للتسجيل سواء البريد جديد أو مسجل، عشان ما نكشفش مين عنده حساب
const SIGNUP_OK = ' تم إنشاء الحساب — بعتنا رابط تفعيل على بريدك. شوفها ف خانه الاسبام او الرسائل غير المرغوب فيها';

// حدود المحاولات (قابلة للتغيير من .env). حد الـIP عالي عن قصد: شبكات الموبايل
// بتحط ناس كتير ورا IP واحد، وحد الحساب هو اللي بيحمي كل حساب لوحده.
const envInt = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};
const LOGIN_IP_LIMIT = envInt('LOGIN_IP_LIMIT', 300); // كل ١٠ دقايق
const SIGNUP_IP_LIMIT = envInt('SIGNUP_IP_LIMIT', 60); // كل ساعة
const LOGIN_ACCOUNT_LIMIT = envInt('LOGIN_ACCOUNT_LIMIT', 8); // محاولات فاشلة كل ١٥ دقيقة
const LOGIN_ACCOUNT_WINDOW_MS = 15 * 60 * 1000;
const SIGNUP_ACCOUNT_LIMIT = envInt('SIGNUP_ACCOUNT_LIMIT', 4); // كل ساعة

function token(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex');
}

function fail(res, status, message, code) {
  return res.status(status).json({ error: message, code });
}

/** تهريب HTML لأي قيمة داخلة من المستخدم. */
function escHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

/**
 * أصل الموقع لروابط البريد: BASE_URL لو مضبوط على دومين حقيقي،
 * وإلا بنبنيه من الطلب نفسه (ورا nginx مع trust proxy ده بيطلع https الصحيح).
 */
function originFor(req) {
  const configured = String(process.env.BASE_URL || '').replace(/\/$/, '');
  if (configured && !/localhost|127\.0\.0\.1|0\.0\.0\.0/.test(configured)) return configured;
  // في الإنتاج مبنيناش الرابط من Host الطلب: الهيدر ده ممكن يتحط من المهاجم،
  // والرابط اللي فيه التوكن يروح لدومينه.
  // أي وضع غير development بيتعامل زي الإنتاج هنا: مبنبناش رابط فيه توكن من Host الطلب
  if (!config.isDev()) {
    throw new Error('BASE_URL مش مضبوط على السيرفر — مينفعش أبني رابط التفعيل من Host الطلب');
  }
  const proto = req.protocol || 'http';
  const host = req.get('host') || 'localhost';
  return `${proto}://${host}`;
}

module.exports = function apiRouter(ctx) {
  const router = express.Router();

  // Express 4 مبيمسكش رفض الـ async: من غيره أي throw جوه معالج async بيبقى
  // unhandled rejection ويوقف العملية. بنلف كل المعالجات هنا مرة واحدة.
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    const original = router[method].bind(router);
    router[method] = (routePath, ...handlers) =>
      original(
        routePath,
        ...handlers.map((fn) =>
          typeof fn === 'function'
            ? (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
            : fn
        )
      );
  }
  // ---------- CSRF ----------
  // SameSite=Lax شغالة، ودي طبقة تانية: أي طلب بيغيّر بيانات لازم يكون JSON
  // (لو فيه body) وجاي من نفس أصل الموقع. من غير كده الطلب بيترفض.
  const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

  function sameHost(value, host) {
    if (!value || !host) return false;
    try {
      return new URL(value).host === host;
    } catch {
      return false;
    }
  }

  router.use((req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();

    const hasBody =
      Number(req.headers['content-length'] || 0) > 0 || Boolean(req.headers['transfer-encoding']);
    const type = String(req.headers['content-type'] || '').toLowerCase();
    if (hasBody && !type.startsWith('application/json')) {
      return fail(res, 415, 'الطلب لازم يبقى JSON', 'content_type');
    }

    const host = req.headers.host || '';
    const origin = req.headers.origin || '';
    const referer = req.headers.referer || '';
    const fromOrigin = sameHost(origin, host);
    const fromReferer = !origin && sameHost(referer, host);
    if (!fromOrigin && !fromReferer) {
      return fail(res, 403, 'الطلب مش جاي من نفس الموقع', 'csrf');
    }
    next();
  });

  const { manager, baseUrl } = ctx;

  /** في الإنتاج لازم SMTP مضبوط: من غيره الحساب بيتعمل ومفيش رابط بيوصل. */
  function mailReady() {
    return mailer.configured() || config.isDev();
  }

  /** وفي الإنتاج كمان BASE_URL حقيقي، عشان الرابط ميتيناش من Host الطلب. */
  function baseUrlReady() {
    if (config.isDev()) return true;
    const configured = String(process.env.BASE_URL || '').replace(/\/$/, '');
    return Boolean(configured) && !/localhost|127\.0\.0\.1|0\.0\.0\.0/.test(configured);
  }

  async function sendVerification(user, req) {
    const link = `${originFor(req)}/verify?token=${user.verify_token}`;
    await mailer.send({
      to: user.email,
      subject: 'تفعيل حسابك في حَيدرة',
      text: `أهلًا ${user.name},\n\nفعّل بريدك من الرابط ده (صالح ٢٤ ساعة):\n${link}\n\nلو مش انت اللي سجلت، تجاهل الرسالة.`,
      html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.8">
        <p>أهلًا ${escHtml(user.name)},</p>
        <p>فعّل بريدك من الرابط ده (صالح ٢٤ ساعة):</p>
        <p><a href="${link}">${link}</a></p>
        <p>لو مش انت اللي سجلت، تجاهل الرسالة.</p>
      </div>`,
    });
    return link;
  }

  // ---------- حالة الأرقام الحقيقية ----------

  router.get('/sessions/status', (req, res) => {
    if (!req.user) return fail(res, 401, 'سجّل دخول الأول', 'auth');
    const rows = db.sessions.listForUser(req.user.id).filter((row) => row.status !== 'removed');
    res.json({
      sessions: rows.map((row) => {
        const live = sessionStatus.live(row.id);
        return { id: row.id, status: row.status, connected: !!live.connected, at: live.at || null, reason: live.reason || null };
      }),
    });
  });

  // ---------- الحساب ----------

  router.get('/me', (req, res) => {
    if (!req.user) return res.json({ user: null });
    res.json({ user: req.user });
  });

  router.post('/auth/signup', async (req, res) => {
    const ip = req.ip || 'unknown';
    // لكل IP: عالي عشان ناس كتير ورا شبكة موبايل واحدة (CGNAT) ما يتحظروش
    const limit = ratelimit.hit(`signup:${ip}`, SIGNUP_IP_LIMIT, 60 * 60 * 1000);
    if (!limit.ok) return fail(res, 429, `محاولات كتير — جرّب بعد ${limit.retryAfter} ثانية`, 'rate');
    if (!baseUrlReady()) {
      return fail(res, 503, 'BASE_URL مش مضبوط على السيرفر — كلّم صاحب الموقع', 'config');
    }
    if (!mailReady()) {
      return fail(res, 503, 'إرسال البريد مش مضبوط على السيرفر دلوقتي — كلّم صاحب الموقع', 'mail_config');
    }
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    // لكل بريد: محاولات التسجيل على نفس البريد (حتى لو مسجل) محدودة
    const acct = ratelimit.hit(`signup-acct:${email.slice(0, 254)}`, SIGNUP_ACCOUNT_LIMIT, 60 * 60 * 1000);
    if (!acct.ok) return fail(res, 429, `محاولات كتير على نفس البريد — جرّب بعد ${acct.retryAfter} ثانية`, 'rate');

    if (name.length < 2 || name.length > 60) return fail(res, 400, 'اكتب اسم صحيح (حرفين على الأقل)');
    if (!EMAIL_RE.test(email)) return fail(res, 400, 'البريد الإلكتروني مش صحيح');
    if (password.length < 8) return fail(res, 400, 'كلمة السر لازم ٨ أحرف على الأقل');

    // موافقة صريحة على الشروط وسياسة الخصوصية — السيرفر بيتحقق بنفسه
    // مش بس الـcheckbox في الصفحة
    const agreed = ['on', '1', 'true', 'yes'].includes(
      String((req.body && req.body.terms) || '').trim().toLowerCase()
    );
    if (!agreed) {
      return fail(res, 400, 'لازم توافق على شروط الاستخدام وسياسة الخصوصية عشان تعمل حساب', 'terms');
    }

    // بنهش كلمة السر قبل أي فحص للبريد: نفس الوقت ونفس الرد سواء البريد جديد
    // أو مسجل، فمحدش يعرف مين عنده حساب من هنا.
    const passwordHash = await auth.hashPassword(password);

    const existing = db.users.byEmail(email);
    if (existing) {
      db.audit.add({ userId: existing.id, action: 'signup_duplicate', ip });
      // صاحب البريد هو اللي يعرف، مش اللي بيحاول يسجل: بنبعته له هو
      await mailer
        .send({
          to: existing.email,
          subject: 'محاولة إنشاء حساب ببريدك في حَيدرة',
          text:
            'حد جرّب يعمل حساب جديد بالبريد ده.\n\n' +
            'لو ده مش انت، تجاهل الرسالة — حسابك زي ما هو ومفيش أي تغيير.\n' +
            'ولو انت نسيت كلمة السر، كلّم الدعم من الموقع.',
          html:
            '<div dir="rtl" style="font-family:sans-serif;line-height:1.8">' +
            '<p>حد جرّب يعمل حساب جديد بالبريد ده.</p>' +
            '<p>لو ده مش انت، تجاهل الرسالة — حسابك زي ما هو ومفيش أي تغيير.</p>' +
            '</div>',
        })
        .catch(() => {});
      return res.status(201).json({ message: SIGNUP_OK });
    }

    const verifyToken = token();
    const user = db.users.create({
      name,
      email,
      passwordHash,
      verifyToken,
      verifyExpires: Date.now() + VERIFY_TTL_MS,
      termsAcceptedAt: Date.now(),
    });

    let link;
    try {
      link = await sendVerification(user, req);
    } catch (err) {
      // الحساب اتعمل خلاص: منسيبوش من غير رسالة واضحة ولا نوقّع العملية
      db.audit.add({ userId: user.id, action: 'verify_mail_failed', meta: err.message, ip });
      return fail(
        res,
        502,
        'اتعمل الحساب بس مش قادرين نبعت رابط التفعيل دلوقتي — سجّل دخول واضغط إعادة إرسال الرابط',
        'mail'
      );
    }
    db.audit.add({ userId: user.id, action: 'signup', ip });

    res.status(201).json({
      message: SIGNUP_OK,
      // رابط التفعيل في الرد للتطوير الصريح بس (NODE_ENV=development)
      devLink: config.isDev() ? link : undefined,
    });
  });

  router.post('/auth/login', async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const ip = req.ip || 'unknown';
    // لكل IP: عالي عشان شبكة موبايل مشتركة ما تحظرش ناس كتير
    const limit = ratelimit.hit(`login:${ip}`, LOGIN_IP_LIMIT, 10 * 60 * 1000);
    if (!limit.ok) return fail(res, 429, `محاولات كتير — جرّب بعد ${limit.retryAfter} ثانية`, 'rate');
    // لكل حساب: المحاولات الفاشلة بس هي اللي بتتعد، ودخول ناجح بيصفّر العدّاد
    const acctKey = `login-acct:${email.slice(0, 254)}`;
    const acct = ratelimit.blocked(acctKey, LOGIN_ACCOUNT_LIMIT);
    if (acct.blocked) return fail(res, 429, `محاولات دخول كتير على الحساب ده — جرّب بعد ${acct.retryAfter} ثانية`, 'rate');

    const row = db.users.byEmail(email);
    // بنقارن مع هاش وهمي لو الحساب مش موجود، عشان وقت الرد يبقى واحد في الحالتين
    const ok = await auth.verifyPasswordOrDummy(password, row && row.password_hash);
    if (!row || !ok) {
      // بنسجل المحاولة الفاشلة في الحالتين (بريد مش موجود أو كلمة سر غلط)،
      // عشان الشغل في الداتابيز يبقى زي بعضه والوقت ما يفرّقش
      ratelimit.hit(acctKey, LOGIN_ACCOUNT_LIMIT, LOGIN_ACCOUNT_WINDOW_MS);
      db.audit.add({ userId: row ? row.id : null, action: 'login_failed', ip });
      return fail(res, 401, 'البريد أو كلمة السر غلط');
    }

    ratelimit.reset(acctKey);
    auth.setSessionCookie(req, res, row);
    db.audit.add({ userId: row.id, action: 'login', ip });
    const next = auth.safeNext(req.body.next);
    res.json({ ok: true, redirect: next, user: auth.publicUser(row) });
  });

  router.post('/auth/logout', (req, res) => {
    // بنلغي التوكن ده بالتحديد في الداتابيز، فمش بينفع حتى لو حد لقط الكوكي
    const payload = auth.verifyToken(req.cookies && req.cookies[auth.COOKIE_NAME]);
    if (payload && payload.jti) {
      db.revokedTokens.add(payload.jti, payload.uid, (Number(payload.exp) || 0) * 1000);
    }
    auth.clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // خروج من كل الأجهزة: أي توكن اتعمل قبل اللحظة دي بيبقى باطل
  router.post('/auth/logout-all', auth.requireAuth, (req, res) => {
    // +1 عشان التوكن اللي اتعمل في نفس الثانية دي كمان يبقى باطل
    const nowSec = Math.floor(Date.now() / 1000) + 1;
    db.users.setSessionsValidAfter(req.user.id, nowSec);
    db.audit.add({ userId: req.user.id, action: 'logout_all', ip: req.ip || null });
    auth.clearSessionCookie(req, res);
    res.json({ ok: true, validAfter: nowSec });
  });

  router.post('/auth/resend', auth.requireAuth, async (req, res) => {
    const row = db.users.byId(req.user.id);
    if (!row) return fail(res, 401, 'لازم تسجل دخول');
    if (row.email_verified) return res.json({ ok: true, message: 'بريدك مفعّل بالفعل' });

    const limit = ratelimit.hit(`resend:${row.id}`, 4, 30 * 60 * 1000);
    if (!limit.ok) return fail(res, 429, `جرّب بعد ${limit.retryAfter} ثانية`, 'rate');
    if (!baseUrlReady()) {
      return fail(res, 503, 'BASE_URL مش مضبوط على السيرفر — كلّم صاحب الموقع', 'config');
    }
    if (!mailReady()) {
      return fail(res, 503, 'إرسال البريد مش مضبوط على السيرفر دلوقتي — كلّم صاحب الموقع', 'mail_config');
    }

    const verifyToken = token();
    db.users.setVerifyToken(row.id, verifyToken, Date.now() + VERIFY_TTL_MS);
    let link;
    try {
      link = await sendVerification(db.users.byId(row.id), req);
    } catch (err) {
      // SMTP واقع: رد واضح بدل ما الطلب يعلّق، والتوكن اللي اتولّد ملوش لازمة
      console.error('[auth] فشل إرسال بريد التفعيل:', err && err.message ? err.message : err);
      db.audit.add({ userId: row.id, action: 'verify_mail_failed', meta: String(err && err.message), ip: req.ip || null });
      return fail(res, 502, 'مش قادرين نبعت البريد دلوقتي — جرّب تاني بعد شوية', 'mail_send');
    }
    res.json({
      ok: true,
      message: 'بعتنا رابط تفعيل جديد.',
      devLink: config.isDev() ? link : undefined,
    });
  });

  // ---------- استعادة كلمة السر ----------

  // رد واحد في الحالتين: بريد مسجل أو مش مسجل، عشان ما نكشفش مين عنده حساب
  const RESET_SENT =
    'لو البريد ده مسجل عندنا، بعتنا عليه رابط لاستعادة كلمة السر. الرابط صالح ساعة واحدة ولمرة واحدة.';

  router.post('/auth/forgot', async (req, res) => {
    const ip = req.ip || 'unknown';
    const limit = ratelimit.hit(`forgot:${ip}`, 5, 15 * 60 * 1000);
    if (!limit.ok) return fail(res, 429, `محاولات كتير — جرّب بعد ${limit.retryAfter} ثانية`, 'rate');
    if (!baseUrlReady()) {
      return fail(res, 503, 'BASE_URL مش مضبوط على السيرفر — كلّم صاحب الموقع', 'config');
    }
    if (!mailReady()) {
      return fail(res, 503, 'إرسال البريد مش مضبوط على السيرفر دلوقتي — كلّم صاحب الموقع', 'mail_config');
    }

    const email = String(req.body.email || '').trim().toLowerCase();
    const row = db.users.byEmail(email);
    let devLink;

    if (row) {
      const resetToken = token();
      db.users.setResetToken(row.id, resetToken, Date.now() + RESET_TTL_MS);
      const link = `${originFor(req)}/reset?token=${resetToken}`;
      db.audit.add({ userId: row.id, action: 'password_reset_request', ip });
      // مش بنستنى البريد: الرد واحد ووقته ما يفرّقش بين بريد مسجل وغيره
      mailer
        .send({
          to: row.email,
          subject: 'استعادة كلمة السر في حَيدرة',
          text:
            `أهلًا ${row.name},\n\n` +
            'وصلنا طلب إنك تغيّر كلمة السر. افتح الرابط ده عشان تحدد كلمة سر جديدة:\n\n' +
            `${link}\n\n` +
            'الرابط صالح لساعة واحدة ولمرة واحدة بس.\n' +
            'لو مش انت اللي طلبت، تجاهل الرسالة — كلمة السر القديمة زي ما هي.',
          html:
            '<div dir="rtl" style="font-family:sans-serif;line-height:1.8">' +
            `<p>أهلًا ${escHtml(row.name)},</p>` +
            '<p>وصلنا طلب إنك تغيّر كلمة السر. اضغط الزرار ده عشان تحدد كلمة سر جديدة:</p>' +
            `<p><a href="${link}" style="display:inline-block;background:#2f6bff;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none">غيّر كلمة السر</a></p>` +
            '<p style="color:#666">الرابط صالح لساعة واحدة ولمرة واحدة بس. لو مش انت اللي طلبت، تجاهل الرسالة — كلمة السر القديمة زي ما هي.</p>' +
            '</div>',
        })
        .catch((err) => db.audit.add({ userId: row.id, action: 'reset_mail_failed', meta: err.message, ip }));
      devLink = config.isDev() ? link : undefined;
    } else {
      // نفس الشغل في الداتابيز برضه (كتابة على صف مش موجود)، عشان وقت الرد
      // ما يفرّقش بين بريد مسجل وبريد مش مسجل
      db.users.setResetToken(0, token(), Date.now() + RESET_TTL_MS);
      db.audit.add({ userId: null, action: 'password_reset_unknown', ip });
    }

    res.json({ ok: true, message: RESET_SENT, devLink });
  });

  router.post('/auth/reset', async (req, res) => {
    const ip = req.ip || 'unknown';
    const limit = ratelimit.hit(`reset:${ip}`, 10, 15 * 60 * 1000);
    if (!limit.ok) return fail(res, 429, `محاولات كتير — جرّب بعد ${limit.retryAfter} ثانية`, 'rate');

    const resetToken = String(req.body.token || '').trim();
    const password = String(req.body.password || '');
    if (password.length < 8) return fail(res, 400, 'كلمة السر لازم ٨ أحرف على الأقل');

    const row = resetToken ? db.users.byResetToken(resetToken) : null;
    if (!row || !row.reset_expires || row.reset_expires < Date.now()) {
      return fail(res, 400, 'الرابط مش صحيح أو انتهت صلاحيته — اطلب رابط جديد', 'reset_token');
    }

    const passwordHash = await auth.hashPassword(password);
    // بيحفظ الكلمة الجديدة وبيشيل التوكن في نفس الخطوة
    db.users.setPassword(row.id, passwordHash);
    // كل جلسة مفتوحة على الحساب بتتقفل: التوكنات اللي اتاخدت قبل اللحظة دي بتبقى باطلة
    // (+1 عشان اللي اتعمل في نفس الثانية دي كمان)
    db.users.setSessionsValidAfter(row.id, Math.floor(Date.now() / 1000) + 1);
    db.audit.add({ userId: row.id, action: 'password_reset', ip });

    res.json({ ok: true, message: 'كلمة السر اتغيرت. سجّل دخول بكلمة السر الجديدة.' });
  });

  // ---------- الخطط ----------

  router.get('/plans', (req, res) => {
    res.json({ plans: plans.PLANS });
  });

  // ---------- الجلسات ----------

  router.post('/sessions/pair', auth.requireAuth, async (req, res) => {
    const user = req.user;
    if (!user.verified) return fail(res, 403, 'فعّل بريدك الأول قبل ما تربط رقم', 'unverified');

    const limit = ratelimit.hit(`pair:${user.id}`, 6, 10 * 60 * 1000);
    if (!limit.ok) return fail(res, 429, `طلبات كتير — جرّب بعد ${limit.retryAfter} ثانية`, 'rate');

    const phone = normalizePhone(req.body.phone);
    if (!isValidPhone(phone)) {
      return fail(res, 400, 'رقم غير صالح — اكتبه بالصيغة الدولية بدون + ولا مسافات (مثال: 201012345678)');
    }

    const already = db.sessions
      .listForUser(user.id)
      .find((row) => row.phone === phone && row.status !== 'removed');
    if (already && (already.status === 'linked' || already.linked_at)) {
      return fail(
        res,
        409,
        'الرقم ده مربوط بالفعل على حسابك — افصل الجلسة القديمة الأول من لوحة التحكم',
        'duplicate'
      );
    }
    if (already) {
      // جلسة لسه ما اتربطتش (كود انتهى أو الاتصال اتقفل): نقفل اتصالها ونشيلها
      // عشان «كود جديد» يشتغل. قبل كده كانت بترد 409 على كود ميت، فالزرار
      // ما كانش بيعمل حاجة والمستخدم بيكتب نفس الكود القديم تاني.
      await manager.stop(already.id);
      manager.removeFiles(already.id);
      db.sessions.remove(already.id);
    }

    const plan = plans.planFor(user);
    const label = String(req.body.label || 'رقم واتساب').trim().slice(0, 40) || 'رقم واتساب';
    const id = 's_' + crypto.randomBytes(8).toString('hex');
    // الفحص والإنشاء في معاملة واحدة: طلبين في نفس اللحظة ما يعدّوش حد الخطة
    const created = db.sessions.createWithinLimit({
      id,
      userId: user.id,
      label,
      phone,
      max: plan.maxNumbers,
    });
    if (!created.ok) {
      if (created.reason === 'duplicate') {
        return fail(
          res,
          409,
          'الرقم ده مربوط بالفعل على حسابك — افصل الجلسة القديمة الأول من لوحة التحكم',
          'duplicate'
        );
      }
      return fail(
        res,
        403,
        plan.maxNumbers === 1
          ? 'الخطة المجانية بتسمح برقم واحد. افصل الرقم الحالي أو رقّي للخطة غير المحدودة.'
          : 'وصلت لحد الأرقام في خطتك.',
        'plan_limit'
      );
    }
    const session = created.session;

    try {
      const result = await manager.requestPairing({ session, phone });
      db.sessions.setCode(id, result.code, result.expiresAt);
      db.audit.add({ userId: user.id, action: 'pair_request', meta: phone, ip: req.ip });
      res.status(201).json({
        id,
        code: result.code,
        expiresAt: result.expiresAt,
        ttlMs: CODE_TTL_MS,
        mock: !!result.mock,
        label,
        phone,
      });
    } catch (err) {
      db.sessions.setStatus(id, 'disconnected', err.message);
      // محاولة فاشلة مش المفروض تاخد مكان في حد الخطة، وملفاتها ما تفضلش على الديسك
      manager.removeFiles(id);
      db.sessions.remove(id);
      db.audit.add({ userId: user.id, action: 'pair_failed', meta: err.message, ip: req.ip });
      return fail(res, 502, 'تعذّر طلب كود الاقتران: ' + err.message, 'whatsapp');
    }
  });

  router.get('/sessions/:id', auth.requireAuth, (req, res) => {
    const session = db.sessions.byId(req.params.id);
    if (!session || session.user_id !== req.user.id) return fail(res, 404, 'الجلسة مش موجودة');
    res.json({
      id: session.id,
      label: session.label,
      phone: session.phone,
      status: session.status,
      code: session.pairing_code,
      expiresAt: session.code_expires,
      error: session.last_error,
    });
  });

  router.delete('/sessions/:id', auth.requireAuth, async (req, res) => {
    const session = db.sessions.byId(req.params.id);
    if (!session || session.user_id !== req.user.id) return fail(res, 404, 'الجلسة مش موجودة');

    await manager.stop(session.id);
    manager.removeFiles(session.id);
    db.sessions.remove(session.id);
    db.audit.add({ userId: req.user.id, action: 'session_remove', meta: session.id, ip: req.ip });
    res.json({ ok: true });
  });

  // ---------- الإدارة ----------

  router.post('/admin/users/:id/plan', (req, res) => {
    if (!req.user) return fail(res, 401, 'سجّل دخول الأول', 'auth');
    if (!req.user.isAdmin) return fail(res, 404, 'الصفحة مش موجودة', 'not_found');

    const id = Number(req.params.id);
    const plan = String(req.body.plan || '');
    if (!Number.isInteger(id) || id <= 0) return fail(res, 400, 'مستخدم غير صحيح');
    // Object.hasOwn مش plans.PLANS[plan] مباشرة: المفاتيح الموروثة زي constructor
    // كانت بتعدي الفحص وتخلي الخطة قيمة غريبة
    if (!Object.hasOwn(plans.PLANS, plan)) return fail(res, 400, 'خطة غير معروفة');

    const target = db.users.byId(id);
    if (!target) return fail(res, 404, 'المستخدم مش موجود');

    db.users.setPlan(target.id, plan);
    db.audit.add({
      userId: req.user.id,
      action: 'admin.set_plan',
      meta: JSON.stringify({ target: target.id, from: target.plan, to: plan }),
      ip: req.ip || null,
    });

    res.json({ ok: true, user: { id: target.id, plan } });
  });

  // تفعيل أو شيل صفة الأدمن
  router.post('/admin/users/:id/admin', (req, res) => {
    if (!req.user) return fail(res, 401, 'سجّل دخول الأول', 'auth');
    if (!req.user.isAdmin) return fail(res, 404, 'الصفحة مش موجودة', 'not_found');

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return fail(res, 400, 'مستخدم غير صحيح');
    const target = db.users.byId(id);
    if (!target) return fail(res, 404, 'المستخدم مش موجود');

    const want = req.body && (req.body.isAdmin === true || req.body.isAdmin === 1 || req.body.isAdmin === '1');
    // ما ينفعش تشيل الأدمن من حسابك إنت — الحساب كان هيقفل على نفسه
    if (target.id === req.user.id && !want) {
      return fail(res, 400, 'مش ممكن تشيل صفة الأدمن من حسابك', 'self');
    }

    db.users.setAdmin(target.id, want);
    db.audit.add({
      userId: req.user.id,
      action: 'admin.set_admin',
      meta: JSON.stringify({ target: target.id, to: !!want }),
      ip: req.ip || null,
    });
    res.json({ ok: true, user: { id: target.id, isAdmin: !!want } });
  });

  // حذف حساب نهائيًا مع أرقامه وملفات جلساته. بيتطلب تأكيد بكتابة بريد الحساب
  router.post('/admin/users/:id/delete', async (req, res) => {
    if (!req.user) return fail(res, 401, 'سجّل دخول الأول', 'auth');
    if (!req.user.isAdmin) return fail(res, 404, 'الصفحة مش موجودة', 'not_found');

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return fail(res, 400, 'مستخدم غير صحيح');
    // ما ينفعش تمسح حسابك إنت
    if (id === req.user.id) return fail(res, 400, 'مش ممكن تحذف حسابك', 'self');
    const target = db.users.byId(id);
    if (!target) return fail(res, 404, 'المستخدم مش موجود');

    // تأكيد من السيرفر نفسه: لازم يتكتب بريد الحساب بالظبط
    const typed = String((req.body && req.body.confirmEmail) || '').trim().toLowerCase();
    if (!typed || typed !== String(target.email).toLowerCase()) {
      return fail(res, 400, 'اكتب بريد الحساب صح عشان تأكد الحذف', 'confirm');
    }

    // نوقف كل أرقامه ونمسح ملفات جلساتها قبل ما نمسح الصفوف
    const owned = db.sessions.listForUser(target.id);
    for (const row of owned) {
      try {
        await manager.stop(row.id);
      } catch {
        /* الجلسة مش متصلة من العملية دي */
      }
      manager.removeFiles(row.id);
    }
    db.users.removeWithData(target.id);
    db.audit.add({
      userId: req.user.id,
      action: 'admin.user_delete',
      meta: JSON.stringify({ target: target.id, email: target.email, sessions: owned.length }),
      ip: req.ip || null,
    });
    res.json({ ok: true, removedSessions: owned.length });
  });

  // فصل رقم من أي حساب (بيسيب الملفات والصف)
  router.post('/admin/sessions/:id/disconnect', async (req, res) => {
    if (!req.user) return fail(res, 401, 'سجّل دخول الأول', 'auth');
    if (!req.user.isAdmin) return fail(res, 404, 'الصفحة مش موجودة', 'not_found');

    const session = db.sessions.byId(req.params.id);
    if (!session || session.status === 'removed') return fail(res, 404, 'الجلسة مش موجودة');

    await manager.stop(session.id);
    db.sessions.setStatus(session.id, 'disconnected', 'فصلها الأدمن');
    sessionStatus.markDisconnected(session.id, 'فصلها الأدمن');
    db.audit.add({
      userId: req.user.id,
      action: 'admin.session_disconnect',
      meta: JSON.stringify({ session: session.id, owner: session.user_id }),
      ip: req.ip || null,
    });
    res.json({ ok: true });
  });

  // حذف رقم من أي حساب (بيمسح الملفات والصف)
  router.post('/admin/sessions/:id/delete', async (req, res) => {
    if (!req.user) return fail(res, 401, 'سجّل دخول الأول', 'auth');
    if (!req.user.isAdmin) return fail(res, 404, 'الصفحة مش موجودة', 'not_found');

    const session = db.sessions.byId(req.params.id);
    if (!session || session.status === 'removed') return fail(res, 404, 'الجلسة مش موجودة');

    await manager.stop(session.id);
    manager.removeFiles(session.id);
    db.sessions.remove(session.id);
    db.audit.add({
      userId: req.user.id,
      action: 'admin.session_delete',
      meta: JSON.stringify({ session: session.id, owner: session.user_id, phone: session.phone }),
      ip: req.ip || null,
    });
    res.json({ ok: true });
  });

  // أي مسار API مش معروف يرد JSON، مش صفحة HTML من راوتر الصفحات
  router.use((req, res) => fail(res, 404, 'المسار مش موجود', 'not_found'));

  return router;
};
