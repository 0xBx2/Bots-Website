'use strict';

const { groupGuard } = require('../lib/group');

module.exports = {
  name: 'open',
  aliases: ['افتح'],
  category: 'إدارة الجروبات',
  description: 'يفتح الجروب: كل الأعضاء يقدروا يبعتوا',
  detail: 'بيرجّع الإرسال للجروب كله من إعدادات واتساب نفسها. لازم أنا أكون أدمن.',
  usage: '.open',
  examples: ['.open'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    try {
      await sock.groupSettingUpdate(g.jid, 'not_announcement');
      reply('اتفتح الجروب — كل الأعضاء يقدروا يبعتوا.');
    } catch (err) {
      reply(`مش قادر أفتحه: ${err.message}`);
    }
  },
};
