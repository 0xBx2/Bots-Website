'use strict';

const { groupGuard } = require('../lib/group');

module.exports = {
  name: 'setdesc',
  aliases: ['وصف'],
  category: 'إدارة الجروبات',
  description: 'يغيّر وصف الجروب',
  detail: 'اكتب الوصف الجديد بعد الأمر. واتساب بيرفض أي وصف أطول من 512 حرف.',
  usage: '.setdesc (الوصف الجديد)',
  examples: ['.setdesc جروب للأغاني والطلبات'],
  async run({ sock, msg, text, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    const value = String(text || '').replace(/^\S+\s*/, '').trim();
    if (!value) return reply('اكتب الوصف الجديد بعد الأمر.');
    if (value.length > 512) return reply('الوصف أطول من 512 حرف، واتساب بيرفضه.');
    try {
      await sock.groupUpdateDescription(g.jid, value);
      reply('اتغير وصف الجروب.');
    } catch (err) {
      reply(`مش قادر أغيّر الوصف: ${err.message}`);
    }
  },
};
