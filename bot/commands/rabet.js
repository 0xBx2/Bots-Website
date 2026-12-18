'use strict';

const config = require('../config');

/**
 * .ربط — بيقول للمستخدم يربط رقمه من الموقع ويديله اللينك.
 *
 * شغال لأي حد في أي شات (مش محتاج أدمن)، ومش بيعمل أي حاجة غير إنه يرد.
 * اللينك من BASE_URL (نفس المتغيّر اللي السيرفر بيستخدمه)، ولو مش مضبوط على
 * دومين حقيقي بيرجع للعنوان الحالي بتاع المنصة.
 */

const LIVE_SITE = config.site.url;

/** أصل الموقع: BASE_URL لو دومين حقيقي، وإلا العنوان الحالي */
function siteUrl() {
  const configured = String(process.env.BASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const isRealDomain = /^https?:\/\//i.test(configured) && !/localhost|127\.0\.0\.1/i.test(configured);
  return isRealDomain ? configured : LIVE_SITE;
}

module.exports = {
  name: 'ربط',
  aliases: ['rabet'],
  category: 'معلومات',
  description: 'بيقولك تربط رقمك من الموقع ويبعتلك اللينك',
  detail: 'شغال لأي حد. بيرد بلينك المنصة ويقولك تربط رقمك من هناك واتبع الخطوات اللي في الصفحة.',
  usage: '.ربط',
  examples: ['.ربط'],
  async run({ reply }) {
    reply(
      [
        'اربط رقمك من الموقع الأول:',
        siteUrl(),
        'سجّل هناك واتبع خطوات الربط اللي في الصفحة.',
      ].join('\n')
    );
  },
};
