'use strict';

module.exports = {
  name: 'info',
  aliases: ['معلومات'],
  category: 'معلومات',
  description: 'معلومات عن المنصة والبوت',
  detail: 'بيوصف المنصة اللي شغالة عليها الجلسة والمكتبة اللي البوت ماشي عليها، من غير ما يكشف أي بيانات خاصة.',
  usage: '.info',
  examples: ['.info'],
  async run({ reply }) {
    reply(
      ['*حَيدرة* — منصة تربط رقم واتساب بالبوت بكود اقتران.', '', 'المنصه : ```https://haydraxbot.duckdns.org/```', 'المكتبة: haydraxbaileys'].join('\n')
    );
  },
};
