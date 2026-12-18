'use strict';

const config = require('../config');

/** .attp — نص → استيكر (الصورة بتترسم بالخط العربي اللي جوه الريبو) */

const { renderText } = require('../lib/textimage');
const { imageToSticker } = require('../lib/sticker');
const prefs = require('../lib/prefs');

module.exports = {
  name: 'attp',
  aliases: ['استيكر_نص'],
  category: 'أدوات',
  description: 'يحوّل النص لاستيكر',
  detail: 'اكتب .attp والنص — البوت بيرسمه على خلفية ويحوّله استيكر WebP بالخط العربي اللي جوه الريبو.',
  usage: '.attp النص',
  examples: ['.attp صباح الخير'],
  async run({ sock, msg, reply, args, session }) {
    const text = String((args || []).join(' ')).trim();
    if (!text) {
      reply('اكتب النص بعد الأمر: .attp صباح الخير');
      return;
    }
    const card = await renderText(text, { width: 512, height: 512, size: 44, watermark: prefs.get(session && session.id).watermark });
    if (!card.ok) {
      reply(card.error);
      return;
    }
    const sticker = await imageToSticker(card.buffer, { pack: config.sticker.pack, author: config.sticker.author });
    if (!sticker.ok) {
      reply(sticker.error);
      return;
    }
    await sock.sendMessage(msg.key.remoteJid, { sticker: sticker.buffer }, { quoted: msg });
  },
};
