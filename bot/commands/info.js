'use strict';

const config = require('../config');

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
      [`*${config.brand.latin} x Bot*`, '', `المنصه : \`\`\`${config.site.url}/\`\`\``, 'المكتبة: haydraxbaileys'].join('\n')
    );
  },
};
