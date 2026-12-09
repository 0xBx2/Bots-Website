'use strict';

/** .simp — كارت SIMP على صورة بترد عليها أو على صورة العضو */

const { sourceImage } = require('../lib/profilepic');
const { stampImage } = require('../lib/textimage');

module.exports = {
  name: 'simp',
  aliases: ['سيمب'],
  category: 'ترفيه',
  description: 'كارت SIMP على صورة',
  detail: 'رد على صورة واكتب .simp، أو منشن عضو والبوت بياخد صورته.',
  usage: '.simp (رد على صورة أو منشن)',
  examples: ['.simp'],
  async run({ sock, msg, reply }) {
    try {
      const buffer = await sourceImage({ sock, msg });
      const res = await stampImage(buffer, 'SIMP');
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
