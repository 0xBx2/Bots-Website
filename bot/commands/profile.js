'use strict';

const { targetOf, findParticipant, isAdmin, userOf } = require('../lib/group');

module.exports = {
  name: 'profile',
  aliases: ['بروفايل', 'الملف'],
  category: 'أدوات',
  description: 'بطاقة عضو تاني: منشن أو رد أو رقم',
  detail:
    'بيجيب اللي واتساب عارفه عن الشخص: رقمه، واسمه لو ظاهر في الجروب، وهل هو أدمن. ' +
    'مفيش صور ولا بيانات محفوظة — كلها معلومات الجروب نفسها.',
  usage: '.profile (منشن أو رد أو رقم)',
  examples: ['.profile @201000000000', '.profile (بالرد على رسالته)'],
  async run({ sock, msg, args, reply }) {
    const target = targetOf(msg, args);
    if (!target) return reply('منشن حد أو رد على رسالته أو اكتب رقمه بعد الأمر.');

    const chat = (msg && msg.key && msg.key.remoteJid) || '';
    const lines = ['*بطاقة العضو*', '', `الرقم: +${userOf(target) || '—'}`];

    if (chat.endsWith('@g.us')) {
      try {
        const meta = await sock.groupMetadata(chat);
        const participants = (meta && meta.participants) || [];
        const member = findParticipant(participants, target);
        const shown = member && (member.name || member.notify);
        lines.push(`الاسم: ${shown || 'مش ظاهر'}`);
        lines.push(`صلاحيته: ${isAdmin(participants, target) ? 'أدمن' : 'عضو'}`);
        lines.push(`في الجروب: ${member ? 'أيوه' : 'لأ'}`);
      } catch {
        lines.push('مش قادر أجيب بيانات الجروب دلوقتي.');
      }
    } else {
      lines.push('الاسم: مش ظاهر في الشات الخاص');
    }

    reply(lines.join('\n'));
  },
};
