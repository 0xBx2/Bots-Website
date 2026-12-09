'use strict';

const { groupGuard, targetOf, memberTag } = require('../lib/group');

module.exports = {
  name: 'ava',
  aliases: ['صورة'],
  category: 'إدارة الجروبات',
  description: 'يبعت صورة بروفايل عضو',
  detail: 'اعمل منشن للعضو أو رد على رسالته أو اكتب رقمه. لو مفيش صورة بروفايل بيقولك.',
  usage: '.ava (منشن أو رد أو رقم)',
  examples: ['.ava @عضو'],
  async run({ sock, msg, args, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;
    const target = targetOf(msg, args);
    if (!target) return reply('اعمل منشن للعضو أو رد على رسالته أو اكتب رقمه.');
    let url = '';
    try {
      url = await sock.profilePictureUrl(target, 'image');
    } catch (err) {
      url = '';
    }
    if (!url) return reply('العضو ده مش حاطط صورة بروفايل.');
    try {
      const tag = await memberTag(sock, g.participants, target);
      await sock.sendMessage(g.jid, { image: { url }, caption: `صورة ${tag.text}` }, { quoted: msg });
    } catch (err) {
      reply(`مش قادر أبعت الصورة: ${err.message}`);
    }
  },
};
