'use strict';

/** .voicechanger — يغيّر صوت الفويس نوت (أعلى أو أوطى) */

const { quotedInfo, downloadQuoted } = require('../lib/sticker');
const sound = require('../lib/soundsticker');

module.exports = {
  name: 'voicechanger',
  aliases: ['تغيير_الصوت'],
  category: 'أدوات',
  description: 'يغيّر صوت الفويس نوت',
  detail:
    'رد على فويس نوت واكتب .voicechanger — بيغيّر النبرة (افتراضي أرفع شوية). ' +
    'اكتب .voicechanger low لو عايز الصوت أوطى.',
  usage: '.voicechanger [low] (رد على فويس)',
  examples: ['.voicechanger', '.voicechanger low'],
  async run({ sock, msg, reply, args }) {
    const quoted = quotedInfo(msg);
    const node = quoted && quoted.node;
    if (!quoted || !node || !node.audioMessage) {
      reply('رد على فويس نوت واكتب .voicechanger.');
      return;
    }
    const low = String((args && args[0]) || '').toLowerCase() === 'low';
    const rate = low ? 0.78 : 1.35;
    const tempo = low ? 1.25 : 0.8;
    let buffer;
    try {
      buffer = await downloadQuoted(sock, msg, quoted);
    } catch {
      reply('مش قادر أنزّل الفويس ده، جرّب تبعته تاني.');
      return;
    }
    if (!sound.hasFfmpeg()) {
      reply('محتاج ffmpeg على السيرفر عشان أغيّر الصوت.');
      return;
    }
    let ogg;
    try {
      const { stdout } = await sound.runFfmpeg(
        ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-vn', '-map', '0:a:0', '-ac', '1', '-ar', '48000',
         '-af', `asetrate=48000*${rate},aresample=48000,atempo=${tempo}`,
         '-c:a', 'libopus', '-b:a', '32k', '-f', 'ogg', 'pipe:1'],
        buffer
      );
      ogg = stdout;
    } catch (err) {
      reply(`مش قادر أعدّل الصوت: ${String(err.message || '').slice(0, 100)}`);
      return;
    }
    if (!ogg || !ogg.length) {
      reply('الصوت طلع فاضي، جرّب فويس تاني.');
      return;
    }
    await sock.sendMessage(msg.key.remoteJid, { audio: ogg, mimetype: sound.AUDIO_MIME, ptt: true }, { quoted: msg });
  },
};
