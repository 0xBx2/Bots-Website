'use strict';

const { groupGuard, userOf } = require('../lib/group');

/** عضوين مختلفين بالعشوائي — بترجع null لو الجروب أقل من اتنين */
function pickTwo(ids) {
  if (ids.length < 2) return null;
  const first = ids[Math.floor(Math.random() * ids.length)];
  let second = first;
  for (let i = 0; i < 10 && second === first; i += 1) second = ids[Math.floor(Math.random() * ids.length)];
  return second === first ? null : [first, second];
}

module.exports = {
  name: 'couple',
  aliases: ['توأم'],
  category: 'إدارة الجروبات',
  description: 'يختار عضوين عشوائيين من الجروب',
  detail: 'مجرد فرفشة: بيختار عضوين مختلفين بالعشوائي وينبّههم. مش بيحفظ أي حاجة ومش بيبعت لأي حد بره الجروب.',
  usage: '.couple',
  examples: ['.couple'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;
    const pair = pickTwo(g.participants.map((p) => p.id).filter(Boolean));
    if (!pair) return reply('محتاج عضوين على الأقل في الجروب.');
    const body = `توأم النهاردة: @${userOf(pair[0])} 💞 @${userOf(pair[1])}`;
    try {
      await sock.sendMessage(g.jid, { text: body, mentions: pair }, { quoted: msg });
    } catch (err) {
      reply(`مش قادر أبعت: ${err.message}`);
    }
  },
};
