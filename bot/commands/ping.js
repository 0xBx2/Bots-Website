'use strict';

module.exports = {
  name: 'ping',
  aliases: ['بينج'],
  description: 'يتأكد إن البوت شغال ويرجع سرعة الاستجابة',
  async run({ reply, startedAt }) {
    const up = Math.floor((Date.now() - startedAt) / 1000);
    reply(`pong 🏓\nمدة التشغيل: ${up} ثانية`);
  },
};
