'use strict';

const { groupGuard } = require('../lib/group');

module.exports = {
  name: 'close',
  aliases: ['اقفل'],
  category: 'إدارة الجروبات',
  description: 'يقفل الجروب: الأدمن بس اللي يبعت',
  detail: 'بيقفل الإرسال للجروب كله من إعدادات واتساب نفسها، مش من البوت. لازم أنا أكون أدمن.',
  usage: '.close',
  examples: ['.close'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    try {
      await sock.groupSettingUpdate(g.jid, 'announcement');
      reply('اتقفل الجروب — الأدمن بس اللي يقدر يبعت دلوقتي.');
    } catch (err) {
      reply(`مش قادر أقفله: ${err.message}`);
    }
  },
};
