'use strict';

const { groupGuard } = require('../lib/group');

module.exports = {
  name: 'link',
  aliases: ['لينك'],
  category: 'إدارة الجروبات',
  description: 'يجيب لينك دعوة الجروب',
  detail: 'بيرجّع لينك الدعوة الحالي للجروب. لازم أنا أكون أدمن عشان واتساب يسمح بيه.',
  usage: '.link',
  examples: ['.link'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    try {
      const code = await sock.groupInviteCode(g.jid);
      reply(`لينك الجروب:\nhttps://chat.whatsapp.com/${code}`);
    } catch (err) {
      reply(`مش قادر أجيب اللينك: ${err.message}`);
    }
  },
};
