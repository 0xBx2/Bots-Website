'use strict';

/** .stupid — كارت STUPID على صورة بترد عليها أو على صورة العضو */

const https = require('https');
const { quotedInfo, mediaOf, downloadQuoted } = require('../lib/sticker');
const { stampImage } = require('../lib/textimage');
const { targetOf } = require('../lib/group');

async function sourceImage({ sock, msg }) {
  const quoted = quotedInfo(msg);
  const media = quoted && mediaOf(quoted);
  if (quoted && media && (media.kind === 'image' || media.kind === 'sticker')) {
    return downloadQuoted(sock, msg, quoted);
  }
  const target = targetOf(msg, []) || (msg.key.participant || msg.key.remoteJid);
  const url = await sock.profilePictureUrl(target, 'image');
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      })
      .on('error', reject);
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
