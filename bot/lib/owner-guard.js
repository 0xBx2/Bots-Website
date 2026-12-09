'use strict';

/**
 * حارس الأوامر الحساسة: الأوامر اللي بتطلّع بايتات رسايل أو بتعيد إرسال ميديا
 * بتشتغل لصاحب البوت بس — في الجروبات وفي الخاص.
 *
 * «صاحب البوت» = الرسالة جاية من حساب البوت نفسه (من جهاز من أجهزة صاحب الرقم).
 * أي حد تاني بياخد رد عام واحد بس، من غير ما نقول له إن الأمر ده موجود لحد تاني
 * ولا إنه بيشتغل عند حد.
 */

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

module.exports = { isOwner, requireOwner };
