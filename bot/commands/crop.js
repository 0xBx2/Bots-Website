'use strict';

const config = require('../config');

/**
 * .crop — بيقص الصورة أو الاستيكر من النص لمربع ٥١٢×٥١٢ (بدل الخلفية الشفافة).
 */

const { quotedInfo, mediaOf, downloadQuoted, imageToSticker } = require('../lib/sticker');

module.exports = {
  name: 'crop',
  aliases: ['قص'],
  category: 'أدوات',
  description: 'يقص الصورة لمربع ويحوّلها استيكر',
  detail: 'رد على صورة أو استيكر واكتب .crop — بياخد النص من الصورة ويطلع استيكر ٥١٢×٥١٢ من غير خلفية شفافة.',
  usage: '.crop (رد على صورة)',
  examples: ['.crop'],
  async run({ sock, msg, reply }) {
    const quoted = quotedInfo(msg);
    const media = quoted && mediaOf(quoted);
    if (!quoted || !media || (media.kind !== 'image' && media.kind !== 'sticker')) {
      reply('رد على صورة أو استيكر واكتب .crop.');
      return;
    }
    let buffer;
    try {
      buffer = await downloadQuoted(sock, msg, quoted);
    } catch {
      reply('مش قادر أنزّل الصورة دي، جرّب تبعتها تاني.');
      return;
    }
    const res = await imageToSticker(buffer, { pack: config.sticker.pack, author: config.sticker.author, fit: 'cover' });
    if (!res.ok) {
      reply(res.error);
      return;
    }
    await sock.sendMessage(msg.key.remoteJid, { sticker: res.buffer }, { quoted: msg });
  },
};
