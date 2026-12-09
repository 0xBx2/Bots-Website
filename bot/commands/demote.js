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
  name: 'demote',
  aliases: ['نزل'],
  category: 'إدارة الجروبات',
  description: 'يشيل صلاحية الأدمن من عضو',
  detail: 'اعمل منشن للعضو أو رد على رسالته. لازم تكون أدمن، ولازم أنا كمان أكون أدمن.',
  usage: '.demote (منشن أو رد)',
  examples: ['.demote @عضو'],
  async run({ sock, msg, args, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    const target = targetOf(msg, args);
    if (!target) return reply('اعمل منشن للعضو أو رد على رسالته.');
    if (isBotOrOwner(sock, g.participants, target)) return reply('مينفعش تعمل كده على البوت أو صاحبه.');
    if (!isAdmin(g.participants, target)) return reply('العضو ده مش أدمن أصلًا.');
    try {
      await sock.groupParticipantsUpdate(g.jid, [target], 'demote');
      const tag = await memberTag(sock, g.participants, target);
      reply(`${tag.text} بقى عضو عادي.`);
    } catch (err) {
      reply(`مش قادر أنزّله: ${err.message}`);
    }
  },
};
