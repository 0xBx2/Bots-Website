'use strict';

const { groupGuard, memberTag } = require('../lib/group');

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
    const pair = pickTwo(g.participants.map((p) => p.id).filter(Boolean));
    if (!pair) return reply('محتاج عضوين على الأقل في الجروب.');
    const a = await memberTag(sock, g.participants, pair[0]);
    const b = await memberTag(sock, g.participants, pair[1]);
    const body = `جواز النهاردة: ${a.text} 💞 ${b.text}`;
    try {
      await sock.sendMessage(g.jid, { text: body, mentions: [a.jid, b.jid] }, { quoted: msg });
    } catch (err) {
      reply(`مش قادر أبعت: ${err.message}`);
    }
  },
};
