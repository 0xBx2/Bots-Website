'use strict';

/** .tovn — صوت أو فيديو → فويس نوت */

const { quotedInfo, downloadQuoted } = require('../lib/sticker');
const sound = require('../lib/soundsticker');

module.exports = {
  name: 'tovn',
  aliases: ['فويس'],
  category: 'أدوات',
  description: 'يحوّل أي صوت لفويس نوت',
  detail: 'رد على صوت أو فيديو واكتب .tovn — البوت بيحوّله Ogg/Opus مونو ٤٨ كيلو ويبعته فويس نوت.',
  usage: '.tovn (رد على صوت)',
  examples: ['.tovn'],
  async run({ sock, msg, reply }) {
    const quoted = quotedInfo(msg);
    const node = quoted && quoted.node;
    if (!quoted || !node || (!node.audioMessage && !node.videoMessage)) {
      reply('رد على صوت أو فيديو واكتب .tovn.');
      return;
    }
    let buffer;
    try {
      buffer = await downloadQuoted(sock, msg, quoted);
    } catch {
      reply('مش قادر أنزّل الملف ده، جرّب تبعته تاني.');
      return;
    }
    const ogg = await sound.toOpusOgg(buffer);
    if (!ogg.ok) {
      reply(ogg.error);
      return;
    }
    await sock.sendMessage(msg.key.remoteJid, { audio: ogg.buffer, mimetype: sound.AUDIO_MIME, ptt: true }, { quoted: msg });
  },
};
