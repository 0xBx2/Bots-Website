'use strict';

const config = require('../config');

const { quotedInfo, mediaOf, downloadQuoted, imageToSticker } = require('../lib/sticker');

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
  name: 'sticker',
  aliases: ['ستيكر', 'ملصق'],
  category: 'أدوات',
  description: 'يحوّل صورة لاستيكر باسم الباكدج اللي تختاره',
  detail:
    'رد على صورة واكتب .sticker. لو عايز اسم تاني للباكدج اكتبه بعده: .sticker باكدج حَيدرة | 0xBx2 — ' +
    'من غير اسم بيفضل Haydra | 0xBx2. التحويل بيحصل على السيرفر بمكتبة sharp، ومفيش أي خدمة خارجية. ' +
    'الفيديو لاستيكر محتاج ffmpeg ومش مدعوم دلوقتي.',
  usage: '.sticker (رد على صورة) [الباكدج | المؤلف]',
  examples: ['.sticker', '.sticker باكدج حَيدرة | 0xBx2'],
  async run({ sock, msg, args, reply }) {
    const quoted = quotedInfo(msg);
    const media = mediaOf(quoted);
    if (!quoted || !media) return reply('رد على صورة واكتب .sticker عشان أحوّلها استيكر.');

    if (media.kind === 'video') {
      return reply('فيديو لاستيكر محتاج ffmpeg على السيرفر ومش مسطّب — الصور بس دلوقتي.');
    }
    if (media.kind !== 'image') return reply('رد على صورة عشان أعمل الاستيكر.');

    let buffer;
    try {
      buffer = await downloadQuoted(sock, msg, quoted);
    } catch {
      return reply('مش قادر أنزّل الصورة دي، جرّب تاني.');
    }

    const { pack, author } = splitPack((args || []).join(' '));
    const res = await imageToSticker(buffer, { pack, author });
    if (!res.ok) return reply(res.error);

    try {
      await sock.sendMessage(msg.key.remoteJid, { sticker: res.buffer }, { quoted: msg });
    } catch (err) {
      reply(`مش قادر أبعت الاستيكر: ${err.message}`);
    }
  },
};
