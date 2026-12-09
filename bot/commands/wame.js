'use strict';

const { userOf } = require('../lib/group');

/** أول jid برقم حقيقي من القايمة — بيفضّل @s.whatsapp.net على @lid */
function phoneOf(candidates) {
  for (const candidate of candidates) {
    const jid = String(candidate || '');
    if (jid.endsWith('@s.whatsapp.net')) return userOf(jid);
  }
  return '';
}

module.exports = {
  name: 'wame',
  aliases: ['راسل'],
  category: 'أدوات',
  description: 'يعمل لينك واتساب لعضو مع نص جاهز',
  detail: 'رد على رسالة العضو واكتب الأمر وبعده النص اللي عايزه جاهز. من غير رد بياخد اللي كتب الأمر.',
  usage: '.wame (النص الجاهز)',
  examples: ['.wame عايز أستفسر عن الأغنية'],
  async run({ msg, text, reply }) {
    const info =
      (msg.message && msg.message.extendedTextMessage && msg.message.extendedTextMessage.contextInfo) || {};
    const number = phoneOf([
      info.participantAlt,
      info.participant,
      msg.key.participantAlt,
      msg.key.participant,
      msg.key.remoteJid,
    ]);
    if (!number) return reply('مش قادر أجيب رقمه من الرسالة دي — جرّب ترد على رسالته أو اكتب الأمر في الشات الفردي.');
    const note = String(text || '').replace(/^\S+\s*/, '').trim();
    reply(note ? `https://wa.me/${number}?text=${encodeURIComponent(note)}` : `https://wa.me/${number}`);
  },
};
