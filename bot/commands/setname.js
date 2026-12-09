'use strict';

const { groupGuard } = require('../lib/group');

module.exports = {
  name: 'setname',
  aliases: ['اسم'],
  category: 'إدارة الجروبات',
  description: 'يغيّر اسم الجروب',
  detail: 'اكتب الاسم الجديد بعد الأمر. واتساب بيرفض أي اسم أطول من 25 حرف.',
  usage: '.setname (الاسم الجديد)',
  examples: ['.setname جروب حَيدرة'],
  async run({ sock, msg, text, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    // اللي بعد اسم الأمر بالظبط — عشان المسافات تفضل زي ما هي
    const value = String(text || '').replace(/^\S+\s*/, '').trim();
    if (!value) return reply('اكتب الاسم الجديد بعد الأمر.');
    if (value.length > 25) return reply('الاسم أطول من 25 حرف، واتساب بيرفضه.');
    try {
      await sock.groupUpdateSubject(g.jid, value);
      reply('اتغير اسم الجروب.');
    } catch (err) {
      reply(`مش قادر أغيّر الاسم: ${err.message}`);
    }
  },
};
