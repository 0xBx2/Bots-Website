'use strict';

const express = require('express');
const { layout } = require('../views/layout');
const pages = require('../views/pages');
const { PLANS, planFor } = require('../lib/plans');
const { sessions, users } = require('../lib/db');
const { safeNext } = require('../lib/auth');
const sessionStatus = require('../lib/session-status');
const commandsMeta = require('../lib/commands-meta');

const BOT_PREFIX = process.env.BOT_PREFIX || '.';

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
      body: pages.plans({ user: res.locals.user }),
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
        })
      );
      return;
    }
    render(res, {
      title: 'الإدارة — حَيدرة',
      description: 'إدارة المستخدمين وتفعيل الخطة غير المحدودة.',
      active: 'admin',
      body: pages.admin({
        me: res.locals.user,
        users: users.listAll(),
        counts: users.counts(),
        sessions: sessions.listAll(),
        plans: Object.values(PLANS),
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

  router.get('/verify', (req, res) => {
    const token = String(req.query.token || '');
    const user = token ? users.byVerifyToken(token) : null;

    let status = 'invalid';
    if (user) {
      if (user.verify_expires && user.verify_expires < Date.now()) {
        status = 'expired';
      } else {
        users.markVerified(user.id);
        status = 'ok';
      }
    }

    render(res, {
      title: 'تفعيل البريد — حَيدرة',
      active: 'verify',
      body: pages.verify({ status, email: user ? user.email : '' }),
    });
  });

  router.use((req, res) => {
    res.status(404).type('html').send(
      layout({ title: 'الصفحة مش موجودة — حَيدرة', active: '', body: pages.notFound(), user: res.locals.user, mock: ctx.mockReason() })
    );
  });

  return router;
};
