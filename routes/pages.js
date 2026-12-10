'use strict';

const express = require('express');
const { layout } = require('../views/layout');
const pages = require('../views/pages');
const legal = require('../views/legal');
const { supportLink } = require('../views/layout');
const { PLANS, planFor } = require('../lib/plans');
const { sessions, users } = require('../lib/db');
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

module.exports = function pagesRouter(ctx) {
  const router = express.Router();

  function render(res, { title, description, active, body, scripts = [], noindex = false, jsonLd = '' }) {
    res.type('html').send(
      layout({
        title,
        description,
        active,
        body,
        user: res.locals.user,
        mock: ctx.mockReason(),
        scripts,
        // لينك الصفحة الرسمي — بيتحسب في server.js من BASE_URL
        canonical: res.locals.canonical,
        noindex,
        jsonLd,
      })
    );
  }

  /**
   * بيانات Schema.org للصفحة الرئيسية: المنصة كمنظمة + الموقع نفسه.
   * بتتبني من أصل الموقع الحقيقي عشان الـ ids تطابق الدومين.
   */
  function siteJsonLd(origin) {
    return JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': `${origin}/#organization`,
          name: 'حَيدرة',
          alternateName: 'HAYDRA',
          url: `${origin}/`,
          logo: `${origin}/img/favicon.svg`,
        },
        {
          '@type': 'WebSite',
          '@id': `${origin}/#website`,
          name: 'حَيدرة',
          alternateName: 'HAYDRA',
          url: `${origin}/`,
          inLanguage: 'ar',
          publisher: { '@id': `${origin}/#organization` },
        },
      ],
    }).replace(/</g, '\\u003c');
  }

  router.get('/', (req, res) => {
    render(res, {
      title: 'حَيدرة — اربط رقمك بالبوت بكود اقتران',
      description: 'منصة حَيدرة تمنحك كود اقتران لرقم واتساب من المتصفح، بدون QR، مع لوحة تحكم لإدارة الجلسات.',
      active: 'home',
      body: pages.home({ user: res.locals.user }),
      jsonLd: siteJsonLd(res.locals.origin || ''),
    });
  });

  router.get('/plans', (req, res) => {
    render(res, {
      title: 'الخطط — حَيدرة',
      description: 'خطة مجانية برقم واحد وخطة غير محدودة. مقارنة كاملة وأسئلة متكررة.',
      active: 'plans',
      body: pages.plans({ user: res.locals.user, pay: PAY }),
    });
  });

  router.get('/terms', (req, res) => {
    render(res, {
      title: 'شروط الاستخدام — حَيدرة',
      description: 'شروط استخدام منصة حَيدرة: الحساب والخطط وربط الأرقام والاستخدام المقبول.',
      active: 'terms',
      body: legal.terms({ supportUrl: supportLink() }),
    });
  });

  router.get('/privacy', (req, res) => {
    render(res, {
      title: 'سياسة الخصوصية — حَيدرة',
      description: 'إيه البيانات اللي منصة حَيدرة بتخزنها ومدة بقائها وإزاي تتواصل معانا بخصوصها.',
      active: 'privacy',
      body: legal.privacy({ supportUrl: supportLink() }),
    });
  });

  router.get('/contact', (req, res) => {
    render(res, {
      title: 'تواصل معانا — حَيدرة',
      description: 'الدعم على واتساب لمنصة حَيدرة.',
      active: 'contact',
      body: legal.contact({ supportUrl: supportLink() }),
    });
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
          canonical: res.locals.canonical,
          noindex: true,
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
      noindex: true,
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
      noindex: true,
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
      noindex: true,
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
      noindex: true,
      description: 'ادخل على حسابك في منصة حَيدرة.',
      active: 'login',
      body: pages.login({ next }),
      scripts: ['/js/auth.js'],
    });
  });

  router.get('/forgot', (req, res) => {
    render(res, {
      title: 'استعادة كلمة السر — حَيدرة',
      noindex: true,
      description: 'اطلب رابط لاستعادة كلمة السر في منصة حَيدرة.',
      active: 'login',
      body: pages.forgot(),
      scripts: ['/js/password.js'],
    });
  });

  // GET بس بيعرض الصفحة: بنفحص التوكن عشان نعرض الفورم لو صالح،
  // ومش بنغيّر أي حاجة — التغيير بيحصل بـ POST بعد ما المستخدم يكتب كلمة السر.
  router.get('/reset', (req, res) => {
    const resetToken = String(req.query.token || '');
    const row = resetToken ? users.byResetToken(resetToken) : null;
    const valid = Boolean(row && row.reset_expires && row.reset_expires >= Date.now());
    render(res, {
      title: 'كلمة سر جديدة — حَيدرة',
      noindex: true,
      description: 'حدد كلمة سر جديدة لحسابك في منصة حَيدرة.',
      active: 'login',
      body: pages.reset({ status: valid ? 'form' : 'invalid', token: valid ? resetToken : '' }),
      scripts: ['/js/password.js'],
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
      description: 'تفعيل بريد حسابك في منصة حَيدرة.',
      active: 'verify',
      noindex: true,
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
      layout({
        title: 'الصفحة مش موجودة — حَيدرة',
        active: '',
        body: pages.notFound(),
        user: res.locals.user,
        mock: ctx.mockReason(),
        canonical: res.locals.canonical,
        noindex: true,
      })
    );
  });

  return router;
};
