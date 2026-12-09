'use strict';

/** .vv2 — يرجّع رسالة «مشاهدة مرة واحدة» كرسالة عادية */

const { unwrapContent } = require('../../lib/view-once');
const { downloadMediaMessage } = require('haydraxbaileys');

module.exports = {
  name: 'vv2',
  aliases: ['مشاهدة_مرة'],
  category: 'أدوات',
  description: 'يفتح رسالة المشاهدة مرة واحدة',
  detail: 'رد على رسالة «مشاهدة مرة واحدة» واكتب .vv2 — البوت بينزّلها ويبعتها عادية (صورة أو فيديو أو صوت).',
  usage: '.vv2 (رد على رسالة مشاهدة مرة)',
  examples: ['.vv2'],
  async run({ sock, msg, reply }) {
    const info =
      (msg.message && msg.message.extendedTextMessage && msg.message.extendedTextMessage.contextInfo) ||
      (msg.message && msg.message.imageMessage && msg.message.imageMessage.contextInfo) ||
      null;
    const quoted = info && info.quotedMessage;
    if (!quoted) {
      reply('رد على رسالة «مشاهدة مرة واحدة» واكتب .vv2.');
      return;
    }
    const { node } = unwrapContent(quoted);
    const kind = node.imageMessage ? 'image' : node.videoMessage ? 'video' : node.audioMessage ? 'audio' : null;
    if (!kind) {
      reply('الرسالة دي مش صورة ولا فيديو ولا صوت.');
      return;
    }
    const key = {
      remoteJid: msg.key.remoteJid,
      id: info.stanzaId,
      participant: info.participant,
      fromMe: false,
    };
    try {
      const buffer = await downloadMediaMessage(
        { key, message: quoted },
        'buffer',
        {},
        { reuploadRequest: sock.updateMediaMessage }
      );
      const payload =
        kind === 'image'
          ? { image: buffer, caption: 'من رسالة مشاهدة مرة واحدة' }
          : kind === 'video'
            ? { video: buffer, caption: 'من رسالة مشاهدة مرة واحدة' }
            : { audio: buffer, mimetype: 'audio/ogg; codecs=opus', ptt: true };
      await sock.sendMessage(msg.key.remoteJid, payload, { quoted: msg });
    } catch (err) {
      reply(`مش قادر أفتح الرسالة: ${String(err.message || '').slice(0, 100)}`);
    }
  },
};
