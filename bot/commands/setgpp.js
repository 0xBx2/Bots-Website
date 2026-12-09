'use strict';

/** .setgpp — صورة الجروب من الصورة اللي بترد عليها */

const { groupGuard } = require('../lib/group');
const { quotedInfo, mediaOf, downloadQuoted } = require('../lib/sticker');

module.exports = {
  name: 'setgpp',
  aliases: ['صورة_الجروب'],
  category: 'إدارة الجروبات',
  description: 'يغيّر صورة الجروب',
  detail: 'رد على صورة واكتب .setgpp — الصورة بتبقى صورة الجروب. لازم أكون أدمن.',
  usage: '.setgpp (رد على صورة)',
  examples: ['.setgpp'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    const quoted = quotedInfo(msg);
    const media = quoted && mediaOf(quoted);
    if (!quoted || !media || media.kind !== 'image') {
      reply('رد على صورة واكتب .setgpp.');
      return;
    }
    try {
      const buffer = await downloadQuoted(sock, msg, quoted);
      await sock.updateProfilePicture(g.jid, { url: buffer });
      reply('غيّرت صورة الجروب.');
    } catch (err) {
      reply(`مش قادر أغيّر الصورة: ${String(err.message || '').slice(0, 100)}`);
    }
  },
};
