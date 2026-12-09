'use strict';

/** .setpp — صورة البوت نفسه من صورة بترد عليها */

const { quotedInfo, mediaOf, downloadQuoted } = require('../lib/sticker');

module.exports = {
  name: 'setpp',
  aliases: ['صورة_البوت'],
  category: 'أساسي',
  description: 'يغيّر صورة البوت',
  detail: 'رد على صورة واكتب .setpp — بتبقى صورة حساب البوت نفسه (لصاحب الرقم بس).',
  usage: '.setpp (رد على صورة)',
  examples: ['.setpp'],
  async run({ sock, msg, reply, fromSelf }) {
    if (!fromSelf) {
      reply('الأمر ده لصاحب الرقم بس.');
      return;
    }
    const quoted = quotedInfo(msg);
    const media = quoted && mediaOf(quoted);
    if (!quoted || !media || media.kind !== 'image') {
      reply('رد على صورة واكتب .setpp.');
      return;
    }
    try {
      const buffer = await downloadQuoted(sock, msg, quoted);
      const me = (sock.authState && sock.authState.creds && sock.authState.creds.me && sock.authState.creds.me.id) || (sock.user && sock.user.id);
      await sock.updateProfilePicture(me, { url: buffer });
      reply('غيّرت صورة البوت.');
    } catch (err) {
      reply(`مش قادر أغيّر الصورة: ${String(err.message || '').slice(0, 100)}`);
    }
  },
};
