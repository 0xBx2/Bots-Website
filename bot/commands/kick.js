'use strict';

const { groupGuard, targetOf, memberTag } = require('../lib/group');

module.exports = {
  name: 'kick',
  aliases: ['اطرد'],
  category: 'إدارة الجروبات',
  description: 'يشيل عضو من الجروب',
  detail: 'اعمل منشن للعضو أو رد على رسالته أو اكتب رقمه. لازم تكون أدمن، ولازم أنا كمان أكون أدمن.',
  usage: '.kick (منشن أو رد أو رقم)',
  examples: ['.kick @عضو', '.kick 201234567890'],
  async run({ sock, msg, args, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    const target = targetOf(msg, args);
    if (!target) return reply('اعمل منشن للعضو أو رد على رسالته أو اكتب رقمه.');
    try {
      await sock.groupParticipantsUpdate(g.jid, [target], 'remove');
      const tag = await memberTag(sock, g.participants, target);
      reply(`اتشال ${tag.text} من الجروب.`);
    } catch (err) {
      reply(`مش قادر أشيله: ${err.message}`);
    }
  },
};
