'use strict';

/**
 * يخلي حساب أدمن (مرة واحدة، من على السيرفر):
 *   node scripts/make-admin.js you@example.com
 * أو يشيل الصفة:
 *   node scripts/make-admin.js you@example.com --off
 */
require('dotenv').config();
const path = require('path');
const { initDb, users } = require('../lib/db');

initDb(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'haydra.db'));

const email = (process.argv[2] || '').trim();
const off = process.argv.includes('--off');

if (!email) {
  console.error('اكتب بريد الحساب: node scripts/make-admin.js you@example.com');
  process.exit(1);
}

const user = users.byEmail(email);
if (!user) {
  console.error('مفيش حساب بالبريد ده:', email);
  process.exit(1);
}

users.setAdmin(user.id, !off);
console.log(off ? `شلنا صفة الأدمن من ${email}` : `${email} بقى أدمن — افتح /admin بعد تسجيل الدخول`);
