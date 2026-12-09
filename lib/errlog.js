'use strict';

/**
 * سجل أخطاء صغير في الذاكرة، بيظهر في لوحة الإدارة (/admin).
 * آخر 100 خطأ بس، ومفيش كتابة على الديسك: مفيش ملف بيكبر ومفيش أسرار بتتسجل.
 * لو السيرفر اتقفل السجل بيبدأ من الأول — ده مقصود.
 */

const MAX = 100;
const items = [];

/**
 * where: مكان الخطأ، زي 'POST /api/pair' أو 'unhandledRejection'
 * msg: نص الخطأ، بيتقصّر وبينضف من الأسطر الزايدة
 */
function add(where, msg) {
  const text = String(msg || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
  items.push({ at: new Date().toISOString(), where: String(where || '').slice(0, 120), msg: text });
  if (items.length > MAX) items.splice(0, items.length - MAX);
}

/** الأحدث الأول. */
function list(limit = 30) {
  return items.slice(-limit).reverse();
}

function count() {
  return items.length;
}

module.exports = { add, list, count, MAX };
