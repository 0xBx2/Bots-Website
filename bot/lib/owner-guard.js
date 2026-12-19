'use strict';

/**
 * حارس الأوامر الحساسة: الأوامر اللي بتطلّع بايتات رسايل أو بتعيد إرسال ميديا
 * بتشتغل لصاحب البوت بس — في الجروبات وفي الخاص.
 *
 * «صاحب البوت» = الرسالة جاية من حساب البوت نفسه (من جهاز من أجهزة صاحب الرقم).
 * أي حد تاني بياخد رد عام واحد بس، من غير ما نقول له إن الأمر ده موجود لحد تاني
 * ولا إنه بيشتغل عند حد.
 */

/**
 * حارس أوامر المطوّر: الأوامر اللي بتقرا/تتحكم في المنصة كلها (إحصائيات،
 * السيرفر، النسخة الاحتياطية، حفظ الحالات) مش في جلسة واحدة.
 *
 * المنصة multi-session: كل يوزر بيربط رقمه، فـ fromSelf معناها «صاحب الجلسة»
 * مش «المطوّر». عشان كده المطوّر بيتعرف من حاجتين:
 *   1. رقمه هو: BOT_OWNER من .env، ولو مش مضبوط config.developer.whatsapp.
 *   2. أو حساب اليوزر اللي مالك الجلسة متسجل is_admin في قاعدة البيانات
 *      (نفس العلم اللي صفحة /admin و scripts/make-admin.js بيستخدموه).
 */

const config = require('../config');
const { getDb } = require('../../lib/db');
const { accountJids, userOf } = require('./group');

const digits = (value) => String(value || '').replace(/\D/g, '');

/** أرقام المطوّر من الإعدادات */
function developerNumbers() {
  const set = new Set();
  for (const value of [process.env.BOT_OWNER, config.developer && config.developer.whatsapp]) {
    const num = digits(value);
    if (num) set.add(num);
  }
  return set;
}

/** أرقام الحساب اللي شغّال دلوقتي (الرقم والـ LID) */
function sessionNumbers(ctx) {
  const set = new Set();
  const forms = accountJids(ctx && ctx.sock, ctx && ctx.creds);
  for (const jid of forms) {
    const num = digits(userOf(jid));
    if (num) set.add(num);
  }
  const phone = digits(ctx && ctx.session && ctx.session.phone);
  if (phone) set.add(phone);
  return set;
}

/** صاحب الجلسة متسجل أدمن في المنصة؟ */
function isAdminSession(session) {
  const id = session && session.id;
  if (!id) return false;
  try {
    const row = getDb()
      .prepare(
        'SELECT u.is_admin AS admin FROM wa_sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?'
      )
      .get(String(id));
    return !!(row && Number(row.admin) === 1);
  } catch {
    return false;
  }
}

/**
 * رقم المطوّر بس — من غير مسار الأدمن.
 *
 * الأوامر اللي بتفتح نطاق على كل الأرقام المربوطة (زي الكتم العام) بتستخدم دي،
 * عشان عميل متسجل أدمن على الموقع ما ياخدش صلاحية على كل الأرقام بمجرد إنه أدمن.
 * وبرضه لازم الرسالة تيجي من حساب الجلسة نفسه (fromSelf) — عشان عضو عادي في
 * جروب على جلسة المطوّر ما يشغّلش الأمر.
 */
function isDeveloperNumber(ctx) {
  if (!ctx || !ctx.fromSelf) return false;
  const wanted = developerNumbers();
  if (!wanted.size) return false;
  for (const num of sessionNumbers(ctx)) {
    if (wanted.has(num)) return true;
  }
  return false;
}

/**
 * الرسالة دي من حساب المطوّر؟
 * رقمه الأول، وبعده مسار الأدمن (حساب اليوزر اللي مالك الجلسة).
 */
function isDeveloper(ctx) {
  if (isDeveloperNumber(ctx)) return true;
  return isAdminSession(ctx && ctx.session);
}

/**
 * بيتأكد إن اللي بيبعت الأمر المطوّر.
 * بيرجّع true لو مسموح، وfalse بعد رد عام لو مش مسموح.
 */
function requireDeveloper(ctx, reply) {
  if (isDeveloper(ctx)) return true;
  if (typeof reply === 'function') reply('مش متاح.');
  return false;
}

/** الرسالة دي من صاحب البوت؟ */
function isOwner(ctx) {
  return !!(ctx && ctx.fromSelf);
}

/**
 * بيتأكد إن اللي بيبعت الأمر صاحب البوت.
 * بيرجّع true لو مسموح، وfalse بعد رد عام لو مش مسموح.
 */
function requireOwner(ctx, reply) {
  if (isOwner(ctx)) return true;
  if (typeof reply === 'function') reply('مش متاح.');
  return false;
}

module.exports = {
  isOwner,
  requireOwner,
  isDeveloper,
  isDeveloperNumber,
  requireDeveloper,
  developerNumbers,
};
