'use strict';

/** .stupid — كارت STUPID على صورة بترد عليها أو على صورة العضو */

const { sourceImage } = require('../lib/profilepic');
const { stampImage } = require('../lib/textimage');

module.exports = {
  name: 'stupid',
  aliases: ['غبي'],
  category: 'ترفيه',
  description: 'كارت STUPID على صورة',
  detail: 'رد على صورة واكتب .stupid، أو منشن عضو والبوت بياخد صورته.',
  usage: '.stupid (رد على صورة أو منشن)',
  examples: ['.stupid'],
  async run({ sock, msg, reply }) {
    try {
      const buffer = await sourceImage({ sock, msg });
      const res = await stampImage(buffer, 'STUPID');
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
