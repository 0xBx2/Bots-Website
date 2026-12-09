'use strict';

const { groupGuard, userOf } = require('../lib/group');

module.exports = {
  name: 'tagall',
  aliases: ['الكل'],
  category: 'إدارة الجروبات',
  description: 'ينبّه كل أعضاء الجروب برسالة',
  detail: 'بيعمل منشن لكل الأعضاء مع رسالتك. من غير رسالة بيبعت تنبيه عادي. مش محتاج إني أكون أدمن.',
  usage: '.tagall (رسالتك)',
  examples: ['.tagall الاجتماع بعد نص ساعة'],
  async run({ sock, msg, text, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;
    const note = String(text || '').replace(/^\S+\s*/, '').trim() || 'تنبيه للكل 👋';
    const ids = g.participants.map((p) => p.id).filter(Boolean);
    if (!ids.length) return reply('مفيش أعضاء في الجروب.');
    const body = [note, '', ids.map((id) => '@' + userOf(id)).join(' ')].join('\n');
    try {
      await sock.sendMessage(g.jid, { text: body, mentions: ids }, { quoted: msg });
    } catch (err) {
      reply(`مش قادر أبعت: ${err.message}`);
    }
  },
};
