'use strict';

const { groupGuard, targetOf, findParticipant, memberTag } = require('../lib/group');

module.exports = {
  name: 'add',
  aliases: ['ضيف'],
  category: 'إدارة الجروبات',
  description: 'يضيف رقم للجروب',
  detail: 'اكتب الرقم بالصيغة الدولية من غير +. لو واتساب رفض الإضافة، ابعت لينك الجروب بدالها.',
  usage: '.add (الرقم)',
  examples: ['.add 201234567890'],
  async run({ sock, msg, args, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    const target = targetOf(msg, args);
    if (!target) return reply('اكتب رقم العضو اللي عايز تضيفه، مثال: 201234567890.');
    if (findParticipant(g.participants, target)) return reply('العضو ده موجود في الجروب أصلًا.');
    try {
      const res = await sock.groupParticipantsUpdate(g.jid, [target], 'add');
      const status = Array.isArray(res) && res[0] && res[0].status ? String(res[0].status) : '';
      if (status && status !== '200') {
        return reply('واتساب رفض الإضافة — غالبًا إعدادات خصوصية الرقم. ابعتله لينك الجروب بالأمر .link بدالها.');
      }
      const tag = await memberTag(sock, g.participants, target);
      reply(`اتضاف ${tag.text} للجروب.`);
    } catch (err) {
      reply(`مش قادر أضيفه: ${err.message}`);
    }
  },
};
