'use strict';

/**
 * وضع التشغيل في مكان واحد.
 * - development: التطوير الصريح. ده الوحيد اللي بيفتح حاجات التطوير
 *   (رابط التفعيل في الرد، الدخول التجريبي، seed).
 * - production: الإنتاج الصريح.
 * - أي حاجة تانية (NODE_ENV مش متظبط أو مكتوب غلط): بنتعامل معاها كإنتاج
 *   في كل الحاجات الحساسة، عشان الغلطة ما تفتحش باب.
 */
function mode() {
  return String(process.env.NODE_ENV || '').trim().toLowerCase();
}

function isDev() {
  return mode() === 'development';
}

function isProduction() {
  return mode() === 'production';
}

module.exports = { mode, isDev, isProduction };
