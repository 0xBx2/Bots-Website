'use strict';

const { bareJid, findParticipant, isAdmin, botJid, senderJids } = require('../lib/group');

module.exports = {
  name: 'me',
  aliases: ['أنا', 'انا', 'بروفايلي'],
  category: 'أدوات',
  description: 'بطاقتك: اسمك ورقمك وحالتك في الجروب',
  detail:
    'بيقرا اللي واتساب عارفه عنك بس: اسمك الظاهر ورقمك، وفي الجروب بيقول لو انت أدمن وكام عضو. ' +
    'مفيش أي بيانات محفوظة عنك في قاعدة البيانات.',
  usage: '.me',
  examples: ['.me'],
  async run({ sock, msg, reply }) {
    const chat = (msg && msg.key && msg.key.remoteJid) || '';
    // في الجروب المرسل في participant، وفي الشات الفردي الرسالة نفسها هي الحساب
    const forms = senderJids(msg);
    const sender =
      forms.find((jid) => jid.endsWith('@s.whatsapp.net')) ||
      bareJid((msg.key && (msg.key.participant || msg.key.participantAlt)) || (msg.key && msg.key.fromMe ? botJid(sock) : chat));
    const me = forms.length ? forms : sender;
    const lines = ['*بطاقتك*', '', `الاسم: ${(msg && msg.pushName) || 'مش معروف'}`, `الرقم: +${sender.split('@')[0] || '—'}`];

    if (chat.endsWith('@g.us')) {
      try {
        const meta = await sock.groupMetadata(chat);
        const participants = (meta && meta.participants) || [];
        lines.push(`الجروب: ${(meta && meta.subject) || 'بدون اسم'}`);
        lines.push(`الأعضاء: ${participants.length}`);
        lines.push(`صلاحيتك: ${isAdmin(participants, me) ? 'أدمن' : 'عضو'}`);
        if (!findParticipant(participants, me)) lines.push('(مش لاقيك في قائمة الأعضاء)');
      } catch {
        lines.push('مش قادر أجيب بيانات الجروب دلوقتي.');
      }
    } else {
      lines.push('الشات: خاص');
    }

    reply(lines.join('\n'));
  },
};
