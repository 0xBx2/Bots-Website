'use strict';

/** .staff — أدمنة الجروب */

const { groupGuard, userOf } = require('../lib/group');

module.exports = {
  name: 'staff',
  aliases: ['الأدمنة', 'admins'],
  category: 'إدارة الجروبات',
  description: 'بيعرض أدمنة الجروب',
  detail: 'بيجيب كل الأعضاء اللي واخدين أدمن أو مشرف عام مع أرقامهم.',
  usage: '.staff',
  examples: ['.staff'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;
    const admins = g.participants.filter((p) => p.admin === 'admin' || p.admin === 'superadmin');
    if (!admins.length) {
      reply('مفيش أدمنة في الجروب ده؟');
      return;
    }
    const lines = admins.map((p, i) => `${i + 1}. +${userOf(p.id)}${p.admin === 'superadmin' ? ' 👑' : ''}`);
    reply(`أدمنة الجروب (${admins.length}):\n${lines.join('\n')}`);
  },
};
