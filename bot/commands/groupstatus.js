'use strict';

/**
 * .groupstatus — ينشر صورة أو فيديو على حالة البوت ويوصل لأعضاء الجروب.
 */

const { groupGuard } = require('../lib/group');
const { requireOwner } = require('../lib/owner-guard');
const { quotedInfo, mediaOf, downloadQuoted } = require('../lib/sticker');

module.exports = {
  name: 'groupstatus',
  aliases: ['حالة_الجروب'],
  category: 'إدارة الجروبات',
  description: 'ينشر ميديا على الحالة لأعضاء الجروب',
  detail:
    'رد على صورة أو فيديو واكتب .groupstatus — البوت بينشرها على حالته وبتوصل لأعضاء الجروب. لازم أكون أدمن. ' +
    'الأمر ده لصاحب الرقم بس.',
  usage: '.groupstatus (رد على صورة أو فيديو)',
  examples: ['.groupstatus'],
  async run({ sock, msg, reply, fromSelf }) {
    // النشر على الحالة لصاحب الرقم بس — أي أدمن جروب ما ينفعش ينشر على حالته
    if (!requireOwner({ fromSelf }, reply)) return;
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    const quoted = quotedInfo(msg);
    const media = quoted && mediaOf(quoted);
    if (!quoted || !media || (media.kind !== 'image' && media.kind !== 'video')) {
      reply('رد على صورة أو فيديو واكتب .groupstatus.');
      return;
    }
    try {
      const buffer = await downloadQuoted(sock, msg, quoted);
      const statusJidList = g.participants.map((p) => p.id).filter(Boolean);
      const payload = media.kind === 'video' ? { video: buffer } : { image: buffer };
      await sock.sendMessage('status@broadcast', payload, { statusJidList });
      reply('نشرتها على الحالة ووصلت لأعضاء الجروب.');
    } catch (err) {
      reply(`مش قادر أنشرها: ${String(err.message || '').slice(0, 100)}`);
    }
  },
};
