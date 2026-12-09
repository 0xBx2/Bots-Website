'use strict';

const { targetOf, findParticipant, isAdmin, userOf, bareJid, pnOf } = require('../lib/group');

module.exports = {
  name: 'profile',
  aliases: ['بروفايل', 'الملف'],
  category: 'أدوات',
  description: 'بطاقة عضو تاني: منشن أو رد أو رقم',
  detail:
    'بيجيب اللي واتساب عارفه عن الشخص: رقمه، واسمه لو ظاهر في الجروب، وهل هو أدمن. ' +
    'ولو صورة البروفايل ظاهرة بيبعتها والبيانات في الكابشن، ولو مخفية بيبعت البيانات نصًا بس.',
  usage: '.profile (منشن أو رد أو رقم)',
  examples: ['.profile @201000000000', '.profile (بالرد على رسالته)'],
  async run({ sock, msg, args, reply }) {
    const chat = (msg && msg.key && msg.key.remoteJid) || '';
    const inGroup = chat.endsWith('@g.us');
    let target = targetOf(msg, args);
    // في الشات الخاص من غير منشن: الطرف التاني هو المقصود
    if (!target && !inGroup && chat) target = bareJid(chat);
    if (!target) return reply('منشن حد أو رد على رسالته أو اكتب رقمه بعد الأمر.');

    let participants = [];
    if (inGroup) {
      try {
        const meta = await sock.groupMetadata(chat);
        participants = (meta && meta.participants) || [];
      } catch {
        participants = null;
      }
    }

    // الرقم الحقيقي دايمًا (PN) — الـ LID مش رقم تليفون وعمره ما بيتعرض
    let pn = '';
    try {
      pn = await pnOf(sock, participants || [], target);
    } catch {
      pn = '';
    }
    const number = pn ? `+${userOf(pn)}` : 'مش معروف';

    const lines = ['*بطاقة العضو*', '', `الرقم: ${number}`];
    if (inGroup && participants) {
      const member = findParticipant(participants, [target, pn].filter(Boolean));
      const shown = member && (member.name || member.notify);
      lines.push(`الاسم: ${shown || 'مش ظاهر'}`);
      lines.push(`صلاحيته: ${isAdmin(participants, [target, pn].filter(Boolean)) ? 'أدمن' : 'عضو'}`);
      lines.push(`في الجروب: ${member ? 'أيوه' : 'لأ'}`);
    } else if (inGroup) {
      lines.push('مش قادر أجيب بيانات الجروب دلوقتي.');
    } else {
      lines.push('الاسم: مش ظاهر في الشات الخاص');
    }
    const caption = lines.join('\n');

    // صورة البروفايل: بالرقم الأول وبعده الـ jid الأصلي. مخفية أو مفيش = نص بس
    let url = '';
    for (const jid of [pn, target]) {
      if (!jid || url) continue;
      try {
        url = (await sock.profilePictureUrl(jid, 'image')) || '';
      } catch {
        url = '';
      }
    }
    if (url) {
      try {
        await sock.sendMessage(chat, { image: { url }, caption }, { quoted: msg });
        return;
      } catch {
        /* الصورة فشلت — نبعت النص */
      }
    }
    reply(caption);
  },
};
