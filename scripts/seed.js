'use strict';

/**
 * بيانات عرض للتصميم فقط:
 *   node scripts/seed.js
 * ينشئ حساب demo@haydra.local مفعّل + جلستين (واحدة متصلة وواحدة بانتظار الكود).
 */
require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const { initDb, users, sessions } = require('../lib/db');
const { hashPassword } = require('../lib/auth');

(async () => {
  initDb(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'haydra.db'));

  const email = 'demo@haydra.local';
  let user = users.byEmail(email);
  if (!user) {
    user = users.create({
      name: 'حمزة',
      email,
      passwordHash: await hashPassword('demo12345'),
      verifyToken: null,
      verifyExpires: null,
    });
    users.markVerified(user.id);
    users.setPlan(user.id, 'unlimited');
    user = users.byId(user.id);
  }

  if (sessions.listForUser(user.id).length === 0) {
    const linked = 's_' + crypto.randomBytes(6).toString('hex');
    sessions.create({ id: linked, userId: user.id, label: 'رقمي الأساسي', phone: '201042120848' });
    sessions.setStatus(linked, 'linked');

    const pending = 's_' + crypto.randomBytes(6).toString('hex');
    sessions.create({ id: pending, userId: user.id, label: 'رقم العمل', phone: '201203682703' });
    sessions.setCode(pending, 'H7K2-9QF4', Date.now() + 1000 * 60 * 2);
  }

  console.log('تم تجهيز حساب العرض:', email, '/ كلمة السر: demo12345');
})();
