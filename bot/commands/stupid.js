'use strict';

/** .stupid — كارت STUPID على صورة بترد عليها أو على صورة العضو */

const https = require('https');
const { quotedInfo, mediaOf, downloadQuoted } = require('../lib/sticker');
const { stampImage } = require('../lib/textimage');
const { targetOf } = require('../lib/group');

const PP_MAX_BYTES = 8 * 1024 * 1024; // أقصى حجم لصورة البروفايل
const PP_TIMEOUT = 10 * 1000; // أقصى وقت نستناه للصورة

async function sourceImage({ sock, msg }) {
  const quoted = quotedInfo(msg);
  const media = quoted && mediaOf(quoted);
  if (quoted && media && (media.kind === 'image' || media.kind === 'sticker')) {
    return downloadQuoted(sock, msg, quoted);
  }
  const target = targetOf(msg, []) || (msg.key.participant || msg.key.remoteJid);
  const url = await sock.profilePictureUrl(target, 'image');
  return new Promise((resolve, reject) => {
    // صورة البروفايل جاية من النت: سقف حجم ووقت عشان ما تعلّقش ولا تكلّم الذاكرة
    const req = https.get(url, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > PP_MAX_BYTES) {
          req.destroy();
          res.destroy();
          reject(new Error('صورة البروفايل أكبر من الحد'));
          return;
        }
        chunks.push(c);
      });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(PP_TIMEOUT, () => {
      req.destroy();
      reject(new Error('صورة البروفايل اتأخرت'));
    });
  });
}

module.exports = {
  name: 'stupid',
  aliases: ['غبي'],
  category: 'ترفيه',
  description: 'كارت STUPID على صورة',
  detail: 'رد على صورة واكتب .stupid، أو منشن عضو والبوت بياخد صورته.',
  usage: '.stupid (رد على صورة أو منشن)',
  examples: ['.stupid'],
  async run({ sock, msg, reply }) {
    try {
      const buffer = await sourceImage({ sock, msg });
      const res = await stampImage(buffer, 'STUPID');
      if (!res.ok) {
        reply(res.error);
        return;
      }
      await sock.sendMessage(msg.key.remoteJid, { image: res.buffer }, { quoted: msg });
    } catch {
      reply('محتاج صورة أشتغل عليها — رد على صورة أو منشن عضو عنده صورة.');
    }
  },
};
