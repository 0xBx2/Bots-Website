'use strict';

const { groupGuard, memberTag, mentionForms, accountJids, bareJid } = require('../lib/group');

/** عضوين مختلفين بالعشوائي — بترجع null لو الجروب أقل من اتنين */
function pickTwo(ids) {
  if (ids.length < 2) return null;
  const first = ids[Math.floor(Math.random() * ids.length)];
  let second = first;
  for (let i = 0; i < 10 && second === first; i += 1) second = ids[Math.floor(Math.random() * ids.length)];
  return second === first ? null : [first, second];
}

module.exports = {
  name: 'زواج',
  // couple و توأم فاضلين كأسماء بديلة عشان أي حد متعوّد على القديم ما يتلخبطش
  aliases: ['couple', 'توأم'],
  category: 'إدارة الجروبات',
  description: 'بيزوّج عضوين عشوائيين من الجروب',
  detail: 'فرفشة: بيختار عضوين مختلفين من الجروب بالعشوائي وينبّههم. مش بيحفظ أي حاجة ومش بيبعت لأي حد بره الجروب.',
  usage: '.زواج',
  examples: ['.زواج', '.couple'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;
    // الأعضاء من groupMetadata لحظة التنفيذ (مفيش كاش ولا ملف محفوظ)، بنشيل
    // أي مدخل من غير id وبنوحّد الشخص اللي بييجي مرتين (LID + رقم) عشان ما
    // يتجوّزش مع نفسه.
    const seen = new Set();
    const ids = [];
    for (const p of g.participants || []) {
      if (!p || !p.id) continue;
      const key = bareJid(p.phoneNumber || p.lid || p.id) || p.id;
      if (seen.has(key)) continue;
      seen.add(key);
      ids.push(p.id);
    }
    const pair = pickTwo(ids);
    if (!pair) return reply('محتاج عضوين على الأقل في الجروب.');
    // حساب البوت نفسه بيتذكر برقمه العادي (PN) مش بالـLID: في الجروبات اللي
    // بقت بتتكلم LID، لولا كده كان بيتذكر كـ«العضو» من غير ما يبان مين هو.
    const mine = accountJids(sock);
    const ownPn = mine.find((jid) => jid.endsWith('@s.whatsapp.net')) || '';
    const asPn = (jid) => (ownPn && mine.includes(bareJid(jid)) ? ownPn : jid);
    const a = await memberTag(sock, g.participants, asPn(pair[0]));
    const b = await memberTag(sock, g.participants, asPn(pair[1]));
    const body = `جواز النهاردة: ${a.text} 💞 ${b.text}`;
    try {
      const mentions = [
        ...new Set([
          ...mentionForms(g.participants, a.jid, asPn(pair[0])),
          ...mentionForms(g.participants, b.jid, asPn(pair[1])),
        ]),
      ];
      await sock.sendMessage(g.jid, { text: body, mentions }, { quoted: msg });
    } catch (err) {
      reply(`مش قادر أبعت: ${err.message}`);
    }
  },
};
