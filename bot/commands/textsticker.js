'use strict';

const config = require('../config');

/**
 * .text — بيكتب نص فوق الصورة ويحوّلها استيكر.
 * الخط بيجي من fonts السيرفر (بيئة STICKER_FONT لو عايز تحدد خط معيّن).
 */

const { quotedInfo, mediaOf, downloadQuoted, imageToSticker } = require('../lib/sticker');

module.exports = {
  name: 'text',
  aliases: ['نص'],
  category: 'أدوات',
  description: 'يكتب نص على الصورة ويحوّلها استيكر',
  detail:
    'رد على صورة واكتب .text والنص بعدها. الكتابة بتحصل على السيرفر بـ sharp، والخط اللي بيدعم العربي ' +
    'بيتقرا من fonts الجهاز (أو STICKER_FONT لو محدد).',
  usage: '.text النص (رد على صورة)',
  examples: ['.text صباح الخير'],
  async run({ sock, msg, reply, args }) {
    const quoted = quotedInfo(msg);
    const media = quoted && mediaOf(quoted);
    if (!quoted || !media || (media.kind !== 'image' && media.kind !== 'sticker')) {
      reply('رد على صورة واكتب .text والنص بعد الأمر.');
      return;
    }
    const text = String((args || []).join(' ')).trim();
    if (!text) {
      reply('اكتب النص بعد الأمر: .text صباح الخير');
      return;
    }
    let buffer;
    try {
      buffer = await downloadQuoted(sock, msg, quoted);
    } catch {
      reply('مش قادر أنزّل الصورة دي، جرّب تبعتها تاني.');
      return;
    }
    const res = await imageToSticker(buffer, { pack: config.sticker.pack, author: config.sticker.author, text });
    if (!res.ok) {
      reply(res.error);
      return;
    }
    await sock.sendMessage(msg.key.remoteJid, { sticker: res.buffer }, { quoted: msg });
  },
};
