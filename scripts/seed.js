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
const sessionStatus = require('../lib/session-status');

// ممنوع في الإنتاج: بيعمل حساب عرض بكلمة سر معروفة وأدمن
if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED !== '1') {
  console.error('مرفوض: scripts/seed.js بيعمل حساب عرض بكلمة سر معروفة — متشغّلوش في الإنتاج.');
  process.exit(1);
}

(async () => {
  initDb(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'haydra.db'));

  const email = 'demo@haydra.local';
  let user = users.byEmail(email);
  if (!user) {
    user = users.create({
      name: 'حَيدرة',
      email,
      passwordHash: await hashPassword('demo12345'),
      verifyToken: null,
      verifyExpires: null,
    });
    users.markVerified(user.id);
    users.setPlan(user.id, 'unlimited');
    user = users.byId(user.id);
  }

  // حساب العرض هو حساب المالك هنا، فبيبقى أدمن عشان صفحة الإدارة تتشاف
  users.setAdmin(user.id, 1);

  for (const extra of [
    { name: 'سارة', email: 'sara@example.com', plan: 'free' },
    { name: 'كريم', email: 'karim@example.com', plan: 'free' },
  ]) {
    if (users.byEmail(extra.email)) continue;
    const created = users.create({
      name: extra.name,
      email: extra.email,
      passwordHash: await hashPassword('demo12345'),
      verifyToken: null,
      verifyExpires: null,
    });
    users.markVerified(created.id);
    users.setPlan(created.id, extra.plan);
  }

  if (sessions.listForUser(user.id).length === 0) {
    const linked = 's_' + crypto.randomBytes(6).toString('hex');
    sessions.create({ id: linked, userId: user.id, label: 'رقمي الأساسي', phone: '201203682703' });
    sessions.setStatus(linked, 'linked');
    // بيانات عرض: الرقم ده بيظهر "متصل الآن" في اللوحة
    sessionStatus.markConnected(linked, '201203682703');

    const pending = 's_' + crypto.randomBytes(6).toString('hex');
    sessions.create({ id: pending, userId: user.id, label: 'رقم العمل', phone: '201203682703' });
    sessions.setCode(pending, 'H7K2-9QF4', Date.now() + 1000 * 60 * 2);
  }

  console.log('تم تجهيز حساب العرض:', email, '/ كلمة السر: demo12345');
})();
