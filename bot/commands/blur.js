'use strict';

const config = require('../config');

/**
 * .blur — استيكر من صورة مبكسلة (مشوّشة). الشدة اختيارية من ١ لـ ٣٠.
 */

const { quotedInfo, mediaOf, downloadQuoted, imageToSticker } = require('../lib/sticker');

module.exports = {
  name: 'blur',
  aliases: ['بلور'],
  category: 'أدوات',
  description: 'يحوّل الصورة لاستيكر مشوّش',
  detail: 'رد على صورة أو استيكر واكتب .blur، أو حدد الشدة: .blur 15. الشدة الافتراضية ١٢.',
  usage: '.blur [الشدة] (رد على صورة)',
  examples: ['.blur', '.blur 20'],
  async run({ sock, msg, reply, args }) {
    const quoted = quotedInfo(msg);
    const media = quoted && mediaOf(quoted);
    if (!quoted || !media || (media.kind !== 'image' && media.kind !== 'sticker')) {
      reply('رد على صورة أو استيكر واكتب .blur.');
      return;
    }
    const asked = parseInt(String((args && args[0]) || ''), 10);
    const sigma = asked && asked >= 1 && asked <= 30 ? asked : 12;
    let buffer;
    try {
      buffer = await downloadQuoted(sock, msg, quoted);
    } catch {
      reply('مش قادر أنزّل الصورة دي، جرّب تبعتها تاني.');
      return;
    }
    const res = await imageToSticker(buffer, { pack: config.sticker.pack, author: config.sticker.author, blur: sigma });
    if (!res.ok) {
      reply(res.error);
      return;
    }
    await sock.sendMessage(msg.key.remoteJid, { sticker: res.buffer }, { quoted: msg });
  },
};
