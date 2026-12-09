'use strict';

const TRUTHS = [
  'إيه أكتر حاجة بتندم عليها عملتها؟',
  'آخر مرة كدبت كانت على مين؟',
  'لو تقدر تغيّر حاجة واحدة في حياتك، هتكون إيه؟',
  'مين الشخص اللي بتثق فيه أكتر من أي حد؟',
  'إيه الحاجة اللي بتخاف منها ومحدش يعرفها؟',
  'إيه أغرب حاجة عملتها وانت لوحدك؟',
  'لو حد قالك رأيك بصراحة فيك، هتتقبل؟',
];

module.exports = {
  name: 'truth',
  aliases: ['صراحة'],
  category: 'ترفيه',
  description: 'سؤال صراحة',
  detail: 'سؤال من قايمة جوه الملف.',
  usage: '.truth',
  examples: ['.truth'],
  async run({ reply }) {
    reply(`🎯 ${TRUTHS[Math.floor(Math.random() * TRUTHS.length)]}`);
  },
};
