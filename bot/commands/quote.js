'use strict';

/**
 * .q — بيحوّل رسالة بترد عليها لكارت اقتباس (صورة) بالنص والخط العربي جوه الريبو.
 */

const prefs = require('../lib/prefs');
const { renderText } = require('../lib/textimage');

function textOfQuoted(msg) {
  const info =
    (msg.message && msg.message.extendedTextMessage && msg.message.extendedTextMessage.contextInfo) ||
    (msg.message && msg.message.imageMessage && msg.message.imageMessage.contextInfo) ||
    (msg.message && msg.message.videoMessage && msg.message.videoMessage.contextInfo) ||
    null;
  const quoted = info && info.quotedMessage;
  if (!quoted) return '';
  const inner = quoted.ephemeralMessage ? quoted.ephemeralMessage.message : quoted;
  return (
    inner.conversation ||
    (inner.extendedTextMessage && inner.extendedTextMessage.text) ||
    (inner.imageMessage && inner.imageMessage.caption) ||
    (inner.videoMessage && inner.videoMessage.caption) ||
    ''
  ).trim();
}

module.exports = {
  name: 'q',
  aliases: ['quote', 'اقتباس'],
  category: 'أدوات',
  description: 'يعمل كارت اقتباس من رسالة',
  detail: 'رد على أي رسالة واكتب .q — البوت بيرسم النص على كارت صورة بالخط العربي اللي جوه الريبو.',
  usage: '.q (رد على رسالة)',
  examples: ['.q'],
  async run({ sock, msg, reply, session }) {
    const text = textOfQuoted(msg);
    if (!text) {
      reply('رد على رسالة فيها نص واكتب .q.');
      return;
    }
    const watermark = prefs.get(session && session.id).watermark;
    const card = await renderText(text, { watermark });
    if (!card.ok) {
      reply(card.error);
      return;
    }
    await sock.sendMessage(msg.key.remoteJid, { image: card.buffer, caption: '' }, { quoted: msg });
  },
};
