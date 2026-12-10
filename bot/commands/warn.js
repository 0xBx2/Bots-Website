'use strict';

const { groupGuard, targetOf, userOf, isBotAdmin, memberTag, memberTagByNumber, mentionForms, accountJids, bareJid, findParticipant } = require('../lib/group');
const settings = require('../lib/groupsettings');
const guards = require('../lib/guards');

/** الهدف هو البوت نفسه أو صاحبه (حساب البوت)؟ بالرقم وبالـ LID */
function isBotOrOwner(sock, participants, target) {
  const mine = accountJids(sock);
  if (mine.includes(bareJid(target))) return true;
  const me = findParticipant(participants, mine);
  return !!me && me === findParticipant(participants, target);
}

module.exports = {
  name: 'warn',
  aliases: ['تحذير'],
  category: 'إدارة الجروبات',
  description: 'تحذيرات الأعضاء والطرد بعد حد معيّن',
  detail:
    'التحذيرات بتتجمّع للعضو، ولما يوصل للحد البوت يطرده (لازم أكون أدمن). «.warn on» بيخلي الفلتر يحذّر لوحده، و«.warn @عضو» بتحذّر بإيدك في أي وقت.',
  usage: '.warn on / off / limit 3 / @عضو / reset @عضو / reset',
  examples: ['.warn @عضو', '.warn limit 3', '.warn reset'],
  async run({ sock, msg, reply, args, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;

    const sub = String(args[0] || '').toLowerCase();
    const now = settings.get(g.jid);
    const botAdmin = isBotAdmin(g.participants, sock);
    const warned = Object.entries(now.warns || {}).filter(([, count]) => Number(count) > 0);

    if (!sub) {
      let list = '';
      if (warned.length) {
        const lines = [];
        for (const [user, n] of warned) {
          const tag = await memberTagByNumber(sock, g.participants, user);
          lines.push(`• ${tag.text}: ${n}`);
        }
        list = `\nاللي عليهم تحذيرات:\n${lines.join('\n')}`;
      }
      reply(
        `التحذيرات: ${now.warn ? 'مفتوحة ✅' : 'مقفولة ❌'}\nالطرد بعد: ${now.warnLimit}\n` +
          `البوت أدمن: ${botAdmin ? 'نعم' : 'لأ (مش هقدر أطرد)'}${list}`
      );
      return;
    }

    if (sub === 'on' || sub === 'off') {
      settings.patch(g.jid, { warn: sub === 'on' });
      reply(sub === 'on' ? 'فتحت التحذيرات — الفلتر هيحذّر لوحده.' : 'قفلت التحذيرات التلقائية (التحذير بإيدك شغال).');
      return;
    }

    if (sub === 'limit') {
      const limit = parseInt(String(args[1] || ''), 10);
      if (!limit || limit < 1 || limit > 20) {
        reply('اكتب رقم من 1 لـ 20: .warn limit 3');
        return;
      }
      settings.patch(g.jid, { warnLimit: limit });
      reply(`تمام — الطرد بقى بعد ${limit} تحذيرات.`);
      return;
    }

    if (sub === 'reset') {
      const target = targetOf(msg, args.slice(1));
      if (target) {
        settings.resetWarn(g.jid, userOf(target));
        const tag = await memberTag(sock, g.participants, target);
        await sock.sendMessage(
          g.jid,
          { text: `مسحت تحذيرات ${tag.text}.`, mentions: mentionForms(g.participants, tag.jid, target) },
          { quoted: msg }
        );
        return;
      }
      settings.resetAllWarns(g.jid);
      reply('مسحت تحذيرات كل الأعضاء.');
      return;
    }

    const target = targetOf(msg, args);
    if (!target) {
      reply('حدد العضو: .warn @عضو أو رد على رسالته بـ .warn');
      return;
    }
    if (isBotOrOwner(sock, g.participants, target)) {
      reply('مينفعش تعمل كده على البوت أو صاحبه.');
      return;
    }
    const count = await guards.applyWarn({
      sock,
      jid: g.jid,
      senderJid: target,
      settingsNow: now,
      botIsAdmin: botAdmin,
      reason: 'تحذير من الأدمن',
      participants: g.participants,
      pushName: msg && msg.pushName,
    });
    if (count == null) reply('مش عارف أحدد العضو.');
  },
};
