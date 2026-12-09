'use strict';

const DARES = [
  'ابعت آخر صورة في معرض صورك للجروب.',
  'قول أطول جملة تقدر تقولها من غير ما تاخد نفس.',
  'اكتب اسمك بالمقلوب ٣ مرات.',
  'غنّي أول حاجة تيجي في دماغك بصوت عالي.',
  'ابعت ستوري دلوقتي وقول فيها إنك بتلعب.',
  'قول حاجة حلوة عن كل واحد في الجروب.',
];

module.exports = {
  name: 'dare',
  aliases: ['تحدي'],
  category: 'ترفيه',
  description: 'تحدي',
  detail: 'تحدي من قايمة جوه الملف.',
  usage: '.dare',
  examples: ['.dare'],
  async run({ reply }) {
    reply(`🔥 ${DARES[Math.floor(Math.random() * DARES.length)]}`);
  },
};
