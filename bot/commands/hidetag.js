'use strict';

const { groupGuard } = require('../lib/group');

module.exports = {
  name: 'hidetag',
  aliases: ['همس'],
  category: 'إدارة الجروبات',
  description: 'ينبّه الكل من غير ما يبان المنشن',
  detail: 'بيبعت رسالتك وبيعمل منشن لكل الأعضاء من غير ما أسماء الأرقام تبان في الرسالة.',
  usage: '.hidetag (رسالتك)',
  examples: ['.hidetag الجروب هيتقفل شوية'],
  async run({ sock, msg, text, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;
    const note = String(text || '').replace(/^\S+\s*/, '').trim();
    if (!note) return reply('اكتب الرسالة اللي عايز تنبّه بيها الكل.');
    const ids = g.participants.map((p) => p.id).filter(Boolean);
    if (!ids.length) return reply('مفيش أعضاء في الجروب.');
    try {
      await sock.sendMessage(g.jid, { text: note, mentions: ids }, { quoted: msg });
    } catch (err) {
      reply(`مش قادر أبعت: ${err.message}`);
    }
  },
};
