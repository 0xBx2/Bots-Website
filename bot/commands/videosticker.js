'use strict';

const config = require('../config');

/**
 * .videosticker — فيديو قصير → استيكر متحرك (أول ٣ ثواني، ٥١٢×٥١٢).
 * التحويل بـ ffmpeg على السيرفر، مفيش أي خدمة خارجية.
 */

const { quotedInfo, mediaOf, downloadQuoted, videoToSticker } = require('../lib/sticker');

module.exports = {
  name: 'videosticker',
  aliases: ['استيكر_فيديو'],
  category: 'أدوات',
  description: 'يحوّل فيديو قصير لاستيكر متحرك',
  detail:
    'رد على فيديو أو صورة متحركة واكتب .videosticker — البوت بياخد أول ٣ ثواني ويعملها استيكر متحرك ٥١٢×٥١٢. ' +
    'التحويل بـ ffmpeg على السيرفر.',
  usage: '.videosticker (رد على فيديو)',
  examples: ['.videosticker'],
  async run({ sock, msg, reply }) {
    const quoted = quotedInfo(msg);
    const media = quoted && mediaOf(quoted);
    if (!quoted || !media || media.kind !== 'video') {
      reply('رد على فيديو قصير واكتب .videosticker.');
      return;
    }
    reply('بحوّل الفيديو...');
    let buffer;
    try {
      buffer = await downloadQuoted(sock, msg, quoted);
    } catch {
      reply('مش قادر أنزّل الفيديو ده، جرّب تبعته تاني.');
      return;
    }
    const res = await videoToSticker(buffer, { pack: config.sticker.pack, author: config.sticker.author });
    if (!res.ok) {
      reply(res.error);
      return;
    }
    await sock.sendMessage(msg.key.remoteJid, { sticker: res.buffer }, { quoted: msg });
  },
};
