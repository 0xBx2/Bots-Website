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
const config = require('../lib/config');

// كلمة سر عشوائية بتتطبع مرة واحدة على الشاشة، ومش بتتحفظ في أي مكان.
function randomPassword() {
  return crypto.randomBytes(9).toString('base64url');
}

// ممنوع في الإنتاج: بيعمل حساب عرض بكلمة سر معروفة وأدمن
if (config.isProduction() && process.env.ALLOW_SEED !== '1') {
  console.error('مرفوض: scripts/seed.js بيعمل حسابات عرض بكلمات سر بتتطبع على الشاشة — متشغّلوش في الإنتاج.');
  process.exit(1);
}

(async () => {
  initDb(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'haydra.db'));

  // الحسابات اللي اتعملت في التشغيل ده، عشان نطبع كلمات السر مرة واحدة في الآخر
  const created = [];

  const email = 'demo@haydra.local';
  let user = users.byEmail(email);
  if (!user) {
    const password = randomPassword();
    user = users.create({
      name: 'حَيدرة',
      email,
      passwordHash: await hashPassword(password),
      verifyToken: null,
      verifyExpires: null,
    });
    created.push({ email, password });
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
    const password = randomPassword();
    const row = users.create({
      name: extra.name,
      email: extra.email,
      passwordHash: await hashPassword(password),
      verifyToken: null,
      verifyExpires: null,
    });
    created.push({ email: extra.email, password });
    users.markVerified(row.id);
    users.setPlan(row.id, extra.plan);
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

  console.log('تم تجهيز حساب العرض:', email);
  if (created.length) {
    console.log('');
    console.log('كلمات السر (بتظهر مرة واحدة بس، ومش متخزنة في أي مكان):');
    for (const row of created) console.log('  ' + row.email + '  ->  ' + row.password);
    console.log('');
    console.log('احفظهم دلوقتي: لو ضاعوا، شغّل seed تاني مش هيعيدهم (الحساب موجود بالفعل).');
  } else {
    console.log('الحسابات كانت موجودة قبل كده — كلمات السر زي ما هي، مش بنغيّرها.');
  }
})();
