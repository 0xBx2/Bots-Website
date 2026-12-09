'use strict';

const express = require('express');
const { layout } = require('../views/layout');
const pages = require('../views/pages');
const { PLANS, planFor } = require('../lib/plans');
const { sessions, users, audit, getDb } = require('../lib/db');
const { safeNext } = require('../lib/auth');
const sessionStatus = require('../lib/session-status');
const commandsMeta = require('../lib/commands-meta');
const errlog = require('../lib/errlog');

const BOT_PREFIX = process.env.BOT_PREFIX || '.';

/** رقم واتساب بالصيغة الدولية من رقم محلي: 01203682703 → 201203682703 */
function waDigits(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return `20${digits.slice(1)}`;
  return digits;
}

/**
 * الدفع اليدوي: رقم واتساب صاحب المنصة والسعر، الاتنين من .env عشان يتغيروا من غير كود.
 * السعر بيتشال لو مش رقم، ولو رقم الواتساب مش متظبط البلوك كله مش بيظهر.
 */
const PAY = {
  whatsapp: waDigits(process.env.PAY_WHATSAPP),
  price: /^\d+([.,]\d+)?$/.test(String(process.env.PAY_PRICE || '').trim())
    ? String(process.env.PAY_PRICE).trim()
    : '',
};

/**
 * الاهتمام بالخطة بيتحفظ في audit_log بنفس user_id (مفيش جدول جديد)،
 * والقراءة من نفس المكان عشان الزرار يعرف إنه مسجّل قبل كده.
 */
function hasInterest(userId, planId) {
  if (!userId) return false;
  const row = getDb()
    .prepare("SELECT id FROM audit_log WHERE user_id = ? AND action = 'plan_interest' AND meta = ? LIMIT 1")
    .get(userId, planId);
  return !!row;
}

module.exports = function pagesRouter(ctx) {
  const router = express.Router();

  function render(res, { title, description, active, body, scripts = [] }) {
    res.type('html').send(
      layout({
        title,
        description,
        active,
        body,
        user: res.locals.user,
        mock: ctx.mockReason(),
        scripts,
      })
    );
  }

  router.get('/', (req, res) => {
    render(res, {
      title: 'حَيدرة — اربط رقمك بالبوت بكود اقتران',
      description: 'منصة حَيدرة تمنحك كود اقتران لرقم واتساب من المتصفح، بدون QR، مع لوحة تحكم لإدارة الجلسات.',
      active: 'home',
      body: pages.home({ user: res.locals.user }),
    });
  });

  router.get('/plans', (req, res) => {
    render(res, {
      title: 'الخطط — حَيدرة',
      description: 'خطة مجانية برقم واحد وخطة غير محدودة. مقارنة كاملة وأسئلة متكررة.',
      active: 'plans',
      body: pages.plans({
        user: res.locals.user,
        pay: PAY,
        interest: { unlimited: hasInterest(res.locals.user && res.locals.user.id, 'unlimited') },
        notice: ['ok', 'already'].includes(String(req.query.interest || '')) ? String(req.query.interest) : '',
      }),
    });
  });

  /**
   * تسجيل الاهتمام بالخطة غير المحدودة من غير ما حد يطلع برة صفحته.
   * الحماية على السيرفر: اللي مش داخل بيتحوّل للدخول ويرجع لنفس الصفحة،
   * واللي داخل بيتسجل اهتمامه مرة واحدة ويرجع لـ/plans برسالة واضحة.
   */
  router.post('/plans/interest', (req, res) => {
    if (!req.user) return res.redirect('/login?next=' + encodeURIComponent('/plans'));
    const planId = String((req.body && req.body.plan) || 'unlimited');
    if (!PLANS[planId] || planId === 'free') return res.redirect('/plans');
    if (hasInterest(req.user.id, planId)) return res.redirect('/plans?interest=already');
    audit.add({ userId: req.user.id, action: 'plan_interest', meta: planId, ip: req.ip });
    res.redirect('/plans?interest=ok');
  });

  router.get('/pair', (req, res) => {
    render(res, {
      title: 'ربط رقم — حَيدرة',
      description: 'اطلب كود اقتران لرقم واتساب وأدخله من التطبيق.',
      active: 'dashboard',
      body: pages.pair({
        user: res.locals.user,
        mock: ctx.mockReason(),
        usage: res.locals.user
          ? {
              used: sessions.countActive(res.locals.user.id),
              limit: planFor(res.locals.user).maxNumbers,
              planName: planFor(res.locals.user).name,
            }
          : null,
      }),
      scripts: ['/js/pair.js'],
    });
  });

  router.get('/commands', (req, res) => {
    render(res, {
      title: 'أوامر البوت — حَيدرة',
      description: 'كل أوامر بوت حَيدرة بشرح تفصيلي، مبنية من ملفات bot/commands نفسها.',
      active: 'commands',
      body: pages.commands({ groups: commandsMeta.grouped(), prefix: BOT_PREFIX }),
    });
  });

  router.get('/admin', (req, res) => {
    // الحماية على السيرفر: مفيش حساب أدمن يعني الصفحة مش موجودة أصلًا
    if (!res.locals.user || !res.locals.user.isAdmin) {
      res.status(404).type('html').send(
        layout({
          title: 'الصفحة مش موجودة — حَيدرة',
          active: '',
          body: pages.notFound(),
          user: res.locals.user,
          mock: ctx.mockReason(),
        })
      );
      return;
    }
    const list = users.listAll();
    const sessionRows = sessions.listAll();
    const plans = Object.values(PLANS);
    // الحالة الحية بتيجي من نبضة البوت (lib/session-status.js) مش من عمود في قاعدة البيانات
    const live = Object.fromEntries(sessionRows.map((row) => [row.id, sessionStatus.live(row.id)]));
    const verified = list.filter((u) => u.email_verified).length;

    render(res, {
      title: 'الإدارة — حَيدرة',
      description: 'إدارة المستخدمين وتفعيل الخطة غير المحدودة.',
      active: 'admin',
      body: pages.admin({
        me: res.locals.user,
        users: list,
        counts: { ...users.counts(), verified, unverified: list.length - verified },
        sessions: sessionRows,
        live,
        plans,
        planCounts: plans.map((p) => ({ id: p.id, name: p.name, count: list.filter((u) => u.plan === p.id).length })),
        errors: errlog.list(30),
        errorCount: errlog.count(),
        botPulse: Object.values(live).some((row) => row.at),
      }),
      scripts: ['/js/admin.js'],
    });
  });

  router.get('/dashboard', (req, res) => {
    if (!res.locals.user) {
      return res.redirect('/login?next=/dashboard');
    }
    const rows = sessions.listForUser(res.locals.user.id);
    render(res, {
      title: 'لوحة التحكم — حَيدرة',
      description: 'إدارة أرقام واتساب المرتبطة بالبوت.',
      active: 'dashboard',
      body: pages.dashboard({
        user: res.locals.user,
        sessions: rows,
        plan: planFor(res.locals.user),
        live: Object.fromEntries(rows.map((row) => [row.id, sessionStatus.live(row.id)])),
      }),
      scripts: ['/js/dashboard.js'],
    });
  });

  router.get('/signup', (req, res) => {
    render(res, {
      title: 'إنشاء حساب — حَيدرة',
      description: 'أنشئ حسابك المجاني في منصة حَيدرة.',
      active: 'signup',
      body: pages.signup(),
      scripts: ['/js/auth.js'],
    });
  });

  router.get('/login', (req, res) => {
    const next = safeNext(req.query.next);
    render(res, {
      title: 'تسجيل الدخول — حَيدرة',
      description: 'ادخل على حسابك في منصة حَيدرة.',
      active: 'login',
      body: pages.login({ next }),
      scripts: ['/js/auth.js'],
    });
  });

  /**
   * حالة التوكن من غير أي تغيير في الحساب.
   * confirm = صالح ومستني ضغطة المستخدم، expired = وقته خلص، invalid = مش موجود.
   */
  function verifyState(token) {
    const user = token ? users.byVerifyToken(token) : null;
    if (!user) return { status: 'invalid', user: null };
    if (user.verify_expires && user.verify_expires < Date.now()) return { status: 'expired', user };
    return { status: 'confirm', user };
  }

  function renderVerify(res, { status, user, token }) {
    render(res, {
      title: 'تفعيل البريد — حَيدرة',
      active: 'verify',
      body: pages.verify({
        status,
        email: user ? user.email : '',
        token: status === 'confirm' ? token : '',
      }),
    });
  }

  // GET بيعرض صفحة تأكيد بس ومش بيغيّر أي حاجة: فاحصين البريد اللي بيفتحوا
  // اللينك لوحدهم ما يقدروش يفعّلوا حساب حد.
  router.get('/verify', (req, res) => {
    const token = String(req.query.token || '');
    const { status, user } = verifyState(token);
    renderVerify(res, { status, user, token });
  });

  // POST هو اللي بيفعّل، بعد ما المستخدم يضغط الزرار بنفسه.
  // التوكن بيتصفّر بعد التفعيل (markVerified) فبيبقى صالح لمرة واحدة.
  router.post('/verify', (req, res) => {
    const token = String((req.body && req.body.token) || req.query.token || '');
    const { status, user } = verifyState(token);
    if (status !== 'confirm') return renderVerify(res, { status, user, token });
    users.markVerified(user.id);
    renderVerify(res, { status: 'ok', user, token: '' });
  });

  router.use((req, res) => {
    res.status(404).type('html').send(
      layout({ title: 'الصفحة مش موجودة — حَيدرة', active: '', body: pages.notFound(), user: res.locals.user, mock: ctx.mockReason() })
    );
  });

  return router;
};
