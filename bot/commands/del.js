'use strict';

const { groupGuard, botJid, userOf } = require('../lib/group');

module.exports = {
  name: 'del',
  aliases: ['امسح'],
  category: 'إدارة الجروبات',
  description: 'يمسح رسالة من الجروب',
  detail: 'اعمل رد على الرسالة اللي عايز تمسحها واكتب الأمر. لازم أنا أكون أدمن.',
  usage: '.del (رد على الرسالة)',
  examples: ['.del'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    const info =
      (msg.message && msg.message.extendedTextMessage && msg.message.extendedTextMessage.contextInfo) || {};
    if (!info.stanzaId) return reply('اعمل رد على الرسالة اللي عايز تمسحها واكتب الأمر.');
    const me = userOf(botJid(sock));
    const key = {
      remoteJid: g.jid,
      id: info.stanzaId,
      fromMe: !!info.participant && userOf(info.participant) === me,
      participant: info.participant || undefined,
    };
    try {
      await sock.sendMessage(g.jid, { delete: key });
    } catch (err) {
      reply(`مش قادر أمسحها: ${err.message}`);
    }
  },
};
