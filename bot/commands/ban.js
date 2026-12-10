'use strict';

const { groupGuard, targetOf, userOf, isBotAdmin, memberTag, mentionForms, accountJids, bareJid, findParticipant } = require('../lib/group');
const settings = require('../lib/groupsettings');

/** الهدف هو البوت نفسه أو صاحبه (حساب البوت)؟ بالرقم وبالـ LID */
function isBotOrOwner(sock, participants, target) {
  const mine = accountJids(sock);
  if (mine.includes(bareJid(target))) return true;
  const me = findParticipant(participants, mine);
  return !!me && me === findParticipant(participants, target);
}

module.exports = {
  name: 'ban',
  aliases: ['حظر'],
  category: 'إدارة الجروبات',
  description: 'يحظر عضو: رسايله بتتشال من الجروب',
  detail:
    'بيضيف العضو لقايمة المحظورين، وأي رسالة يبعتها البوت بيمسحها (لازم أكون أدمن عشان أمسح). ' +
    'للإلغاء: .unban، ولسهولة المراجعة: .banlist',
  usage: '.ban @عضو / .unban @عضو / .banlist',
  examples: ['.ban @عضو', '.unban @عضو', '.banlist'],
  async run({ sock, msg, reply, args, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;

    const sub = String(args[0] || '').toLowerCase();
    const botAdmin = isBotAdmin(g.participants, sock);

    if (sub === 'list' || sub === 'banlist') {
      const list = settings.get(g.jid).banned;
      reply(list.length ? `المحظورين (${list.length}):\n• ${list.join('\n• ')}` : 'مفيش حد محظور في الجروب ده.');
      return;
    }

    const isUnban = sub === 'unban' || sub === 'إلغاء';
    const target = targetOf(msg, isUnban ? args.slice(1) : args);
    if (!target) {
      reply('حدد العضو: .ban @عضو أو رد على رسالته واكتب .ban');
      return;
    }

    if (isUnban) {
      settings.unban(g.jid, userOf(target));
      const tag = await memberTag(sock, g.participants, target);
      await sock.sendMessage(
        g.jid,
        { text: `شلت الحظر عن ${tag.text}.`, mentions: mentionForms(g.participants, tag.jid, target) },
        { quoted: msg }
      );
      return;
    }

    if (isBotOrOwner(sock, g.participants, target)) {
      reply('مينفعش تعمل كده على البوت أو صاحبه.');
      return;
    }
    const tag = await memberTag(sock, g.participants, target);
    settings.ban(g.jid, userOf(target));
    await sock.sendMessage(
      g.jid,
      {
        text: `اتحظر ${tag.text} — رسايله هتتشال.${botAdmin ? '' : ' (لازم أكون أدمن عشان أمسح فعلاً)'}`,
        mentions: mentionForms(g.participants, tag.jid, target),
      },
      { quoted: msg }
    );
  },
};
