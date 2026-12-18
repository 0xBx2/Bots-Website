'use strict';

const config = require('../config');

const { quotedInfo, mediaOf, downloadQuoted, retake } = require('../lib/sticker');

const DEFAULT_PACK = config.sticker.pack;
const DEFAULT_AUTHOR = config.sticker.author;

/** "الباكدج | المؤلف" → { pack, author }، وأي جزء ناقص بياخد الافتراضي */
function splitPack(text) {
  const raw = String(text || '').trim();
  if (!raw) return { pack: DEFAULT_PACK, author: DEFAULT_AUTHOR };
  const [pack, ...rest] = raw.split('|');
  return {
    pack: (pack || '').trim() || DEFAULT_PACK,
    author: rest.join('|').trim() || DEFAULT_AUTHOR,
  };
}

module.exports = {
  name: 'take',
  aliases: ['خد', 'هات_الاستيكر'],
  category: 'أدوات',
  description: 'بيغيّر اسم الباكدج والمؤلف لاستيكر موجود (رد على الاستيكر)',
  detail:
    'رد على أي استيكر واكتب .take، والاسم بيتغيّر لـ Haydra | 0xBx2. لو عايز اسم تاني ' +
    'اكتبه بعده: .take باكدج حَيدرة | 0xBx2. التعديل بيحصل على السيرفر بمكتبة node-webpmux ' +
    'اللي بتكتب الـ EXIF جوه ملف WebP نفسه — مفيش أي خدمة خارجية، والاستيكر الأصلي ما بيتغيّرش شكله.',
  usage: '.take [الباكدج | المؤلف]',
  examples: ['.take', '.take باكدج حَيدرة | 0xBx2', '.take My Pack | My Name'],
  async run({ sock, msg, args, reply }) {
    const quoted = quotedInfo(msg);
    if (!quoted) return reply('رد على استيكر واكتب .take عشان أغيّر اسم الباكدج.');

    const media = mediaOf(quoted);
    if (!media || media.kind !== 'sticker') {
      return reply('الأمر ده للاستيكرات بس — رد على استيكر WebP.');
    }
    const mime = String((media.media && media.media.mimetype) || '').toLowerCase();
    if (mime && mime !== 'image/webp') {
      return reply('الملف ده مش استيكر WebP، مش هقدر أعدّل اسمه.');
    }

    let buffer;
    try {
      buffer = await downloadQuoted(sock, msg, quoted);
    } catch {
      return reply('مش قادر أنزّل الاستيكر ده، جرّب تاني.');
    }

    const { pack, author } = splitPack((args || []).join(' '));
    const res = await retake(buffer, { pack, author });
    if (!res.ok) return reply(res.error);

    try {
      await sock.sendMessage(msg.key.remoteJid, { sticker: res.buffer }, { quoted: msg });
    } catch (err) {
      reply(`مش قادر أبعت الاستيكر: ${err.message}`);
    }
  },
};
