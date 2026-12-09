'use strict';

/**
 * .sdump — يطلّع بايتات استيكر بصوت وصل بالبوت كـ base64.
 *
 * ليه؟ عشان نقدر نفك الرسالة الحقيقية بالظبط بره السيرفر لو احتجنا، من غير
 * ما نعيد بناءها. بنستخدمه وقت التشخيص بس.
 */

const { quotedInfo } = require('../lib/sticker');
const sound = require('../lib/soundsticker');

module.exports = {
  name: 'sdump',
  aliases: ['طبع_الصوت'],
  category: 'المطوّر',
  description: 'يطبّع بايتات استيكر بصوت وصل (base64)',
  detail: 'رد على استيكر بصوت وصل للبوت واكتب .sdump — بيرد ببايتات الرسالة زي ما وصلت في base64.',
  usage: '.sdump (رد على استيكر بصوت)',
  examples: ['.sdump'],
  async run({ msg, reply }) {
    const quoted = quotedInfo(msg);
    const node = quoted && quoted.node;
    if (!node) {
      reply('رد على استيكر بصوت وصل من حد.');
      return;
    }
    const stanzaId = (quoted.info && quoted.info.stanzaId) || null;
    const raw = (node.__raw && node.__raw.length ? node.__raw : null) || sound.recallRaw(stanzaId);
    if (!raw) {
      reply('مفيش بايتات محفوظة للاستيكر ده — لازم يكون وصل للبوت بعد آخر تحديث.');
      return;
    }
    const b64 = Buffer.from(raw).toString('base64');
    const chunks = b64.match(/.{1,900}/g) || [];
    reply(`بايتات ${raw.length} بايت · ${sound.VERSION}\n${chunks.join('\n')}`);
  },
};
