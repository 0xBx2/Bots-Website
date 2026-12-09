'use strict';

/** .wasted — كارت WASTED على صورة بترد عليها أو على صورة العضو */

const { sourceImage } = require('../lib/profilepic');
const { stampImage } = require('../lib/textimage');

module.exports = {
  name: 'wasted',
  aliases: ['ضاع'],
  category: 'ترفيه',
  description: 'كارت WASTED على صورة',
  detail: 'رد على صورة واكتب .wasted، أو منشن عضو والبوت بياخد صورته.',
  usage: '.wasted (رد على صورة أو منشن)',
  examples: ['.wasted'],
  async run({ sock, msg, reply }) {
    try {
      const buffer = await sourceImage({ sock, msg });
      const res = await stampImage(buffer, 'WASTED');
      if (!res.ok) {
        reply(res.error);
        return;
      }
      await sock.sendMessage(msg.key.remoteJid, { image: res.buffer }, { quoted: msg });
    } catch {
      reply('محتاج صورة أشتغل عليها — رد على صورة أو منشن عضو عنده صورة.');
    }
  },
};
