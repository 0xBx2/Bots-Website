'use strict';

module.exports = {
  name: 'owner',
  aliases: ['المطور', 'مطور'],
  category: 'المطوّر',
  description: 'بيانات مطوّر البوت',
  detail: 'بيقرا رقم المطوّر من BOT_OWNER في ملف .env، فتقدر تغيّره من غير ما تلمس الكود.',
  usage: '.owner',
  examples: ['.owner', '.المطور'],
  async run({ reply }) {
    const owner = process.env.BOT_OWNER || '201042120848';
    reply(`*المطوّر*\nhttps://wa.me/${owner}\nGitHub: github.com/0xBx2`);
  },
};
