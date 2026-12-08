'use strict';

const express = require('express');
const { layout } = require('../views/layout');
const pages = require('../views/pages');
const { planFor } = require('../lib/plans');
const { sessions, users } = require('../lib/db');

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
        mock: ctx.isMock(),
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
        mock: ctx.isMock(),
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

  router.get('/dashboard', (req, res) => {
    if (!res.locals.user) {
      return res.redirect('/login?next=/dashboard');
    }
    render(res, {
      title: 'لوحة التحكم — حَيدرة',
      description: 'إدارة أرقام واتساب المرتبطة بالبوت.',
      active: 'dashboard',
      body: pages.dashboard({
        user: res.locals.user,
        sessions: sessions.listForUser(res.locals.user.id),
        plan: planFor(res.locals.user),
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
    const next = typeof req.query.next === 'string' && req.query.next.startsWith('/') ? req.query.next : '/dashboard';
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
      layout({ title: 'الصفحة مش موجودة — حَيدرة', active: '', body: pages.notFound(), user: res.locals.user, mock: ctx.isMock() })
    );
  });

  return router;
};
