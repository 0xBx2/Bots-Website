'use strict';

module.exports = {
  name: 'ping',
  aliases: ['بينج'],
  category: 'أساسي',
  description: 'يتأكد إن البوت شغال ويرجع سرعة الاستجابة',
  detail: 'أول أمر تجربه بعد أي تحديث أو restart. لو رد، معناها العملية شغالة والجلسة متصلة.',
  usage: '.ping',
  examples: ['.ping', '.بينج'],
  async run({ reply, startedAt }) {
    const up = Math.floor((Date.now() - startedAt) / 1000);
    reply(`pong 🏓\nمدة التشغيل: ${up} ثانية`);
  },
};
