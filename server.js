'use strict';

require('dotenv').config();

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const { initDb, users } = require('./lib/db');
const auth = require('./lib/auth');
const { WhatsAppManager } = require('./lib/whatsapp');
const sessionStatus = require('./lib/session-status');
const pagesRouter = require('./routes/pages');
const apiRouter = require('./routes/api');

const PORT = Number(process.env.PORT || 3000);
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const MOCK = String(process.env.WHATSAPP_MOCK || '') === '1';

initDb(process.env.DB_FILE || path.join(__dirname, 'data', 'haydra.db'));

const db = require('./lib/db');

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
    maxAge: process.env.NODE_ENV === 'production' ? '7d' : 0,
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

const ctx = { manager, baseUrl: BASE_URL, isMock: () => manager.mock };

app.use('/api', apiRouter(ctx));
app.use('/', pagesRouter(ctx));

app.use((err, req, res, next) => {
  console.error('[error]', err);
  if (req.path.startsWith('/api/')) {
    return res.status(500).json({ error: 'خطأ في السيرفر' });
  }
  res.status(500).type('text').send('خطأ في السيرفر');
});

app.listen(PORT, () => {
  console.log('\n  HAYDRA  ·  منصة حَيدرة');
  console.log(`  http://localhost:${PORT}`);
  console.log(`  وضع واتساب: ${manager.mock ? 'تجريبي (بدون اتصال)' : 'حقيقي عبر haydraxbaileys'}`);
  if (!process.env.SMTP_HOST) console.log('  البريد: غير مضبوط — روابط التفعيل هتتطبع في التيرمنال');
  console.log('');
});

module.exports = app;
