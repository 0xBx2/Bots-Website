'use strict';

const { groupGuard, targetOf, isAdmin, memberTag, accountJids, bareJid, findParticipant } = require('../lib/group');

/** الهدف هو البوت نفسه أو صاحبه (حساب البوت)؟ بالرقم وبالـ LID */
function isBotOrOwner(sock, participants, target) {
  const mine = accountJids(sock);
  if (mine.includes(bareJid(target))) return true;
  const me = findParticipant(participants, mine);
  return !!me && me === findParticipant(participants, target);
}

module.exports = {
  name: 'promote',
  aliases: ['رفع'],
  category: 'إدارة الجروبات',
  description: 'يخلي عضو أدمن في الجروب',
  detail: 'اعمل منشن للعضو أو رد على رسالته. لازم تكون أدمن، ولازم أنا كمان أكون أدمن.',
  usage: '.promote (منشن أو رد)',
  examples: ['.promote @عضو'],
  async run({ sock, msg, args, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    const target = targetOf(msg, args);
    if (!target) return reply('اعمل منشن للعضو أو رد على رسالته.');
    if (isBotOrOwner(sock, g.participants, target)) return reply('مينفعش تعمل كده على البوت أو صاحبه.');
    if (isAdmin(g.participants, target)) return reply('العضو ده أدمن أصلًا.');
    try {
      await sock.groupParticipantsUpdate(g.jid, [target], 'promote');
      const tag = await memberTag(sock, g.participants, target);
      reply(`بقى ${tag.text} أدمن.`);
    } catch (err) {
      reply(`مش قادر أرفّعه: ${err.message}`);
    }
  },
};
