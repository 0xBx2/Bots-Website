'use strict';

const { quotedInfo, mediaOf, downloadQuoted, stickerToImage } = require('../lib/sticker');

module.exports = {
  name: 'toimg',
  aliases: ['للصورة', 'toimage'],
  category: 'أدوات',
  description: 'يحوّل الاستيكر لصورة',
  detail:
    'رد على استيكر واكتب .toimg، هيرجعلك صورة PNG بنفس المقاس. الاستيكر المتحرك بيرجع منه أول لقطة بس. ' +
    'التحويل على السيرفر بمكتبة sharp، مفيش أي خدمة خارجية.',
  usage: '.toimg (رد على استيكر)',
  examples: ['.toimg'],
  async run({ sock, msg, reply }) {
    const quoted = quotedInfo(msg);
    const media = mediaOf(quoted);
    if (!quoted || !media) return reply('رد على استيكر واكتب .toimg عشان أحوّله صورة.');
    if (media.kind !== 'sticker') return reply('رد على استيكر، مش على حاجة تانية.');

    let buffer;
    try {
      buffer = await downloadQuoted(sock, msg, quoted);
    } catch {
      return reply('مش قادر أنزّل الاستيكر ده، جرّب تاني.');
    }

    const res = await stickerToImage(buffer);
    if (!res.ok) return reply(res.error);

    try {
      await sock.sendMessage(msg.key.remoteJid, { image: res.buffer, mimetype: 'image/png' }, { quoted: msg });
    } catch (err) {
      reply(`مش قادر أبعت الصورة: ${err.message}`);
    }
  },
};
