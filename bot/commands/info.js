'use strict';

module.exports = {
  name: 'info',
  aliases: ['معلومات'],
  description: 'معلومات عن المنصة والبوت',
  async run({ reply }) {
    reply(
      ['*حَيدرة* — منصة تربط رقم واتساب بالبوت بكود اقتران.', '', 'الموقع: لوحة التحكم على سيرفرك', 'المكتبة: haydraxbaileys'].join('\n')
    );
  },
};
