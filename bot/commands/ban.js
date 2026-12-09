'use strict';

const { groupGuard, targetOf, userOf, botJid, isAdmin } = require('../lib/group');
const settings = require('../lib/groupsettings');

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
    const botAdmin = isAdmin(g.participants, botJid(sock));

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
      await sock.sendMessage(g.jid, { text: `شلت الحظر عن @${userOf(target)}.`, mentions: [target] }, { quoted: msg });
      return;
    }

    settings.ban(g.jid, userOf(target));
    await sock.sendMessage(
      g.jid,
      {
        text: `اتحظر @${userOf(target)} — رسايله هتتشال.${botAdmin ? '' : ' (لازم أكون أدمن عشان أمسح فعلاً)'}`,
        mentions: [target],
      },
      { quoted: msg }
    );
  },
};
