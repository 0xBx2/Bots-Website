'use strict';

module.exports = {
  name: 'owner',
  aliases: ['المطور', 'مطور'],
  description: 'بيانات مطوّر البوت',
  async run({ reply }) {
    const owner = process.env.BOT_OWNER || '201042120848';
    reply(`*المطوّر*\nhttps://wa.me/${owner}\nGitHub: github.com/0xBx2`);
  },
};
