'use strict';

const { groupGuard, memberTags } = require('../lib/group');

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
    // كل منشن بيطلع برقمه الحقيقي — ولو رقم حد مش معروف مابيتكتبش LID خام
    const tags = await memberTags(sock, g.participants, ids);
    const tokens = tags.filter((t) => t.mention).map((t) => t.text);
    const body = [note, '', tokens.join(' ')].join('\n').trim();
    try {
      await sock.sendMessage(g.jid, { text: body, mentions: ids }, { quoted: msg });
    } catch (err) {
      reply(`مش قادر أبعت: ${err.message}`);
    }
  },
};
