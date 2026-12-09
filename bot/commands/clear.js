'use strict';

/**
 * .clear — بيمسح الرسايل اللي البوت حافظها للجروب (اللي .antidelete بيرجّعها).
 * واتساب مش بيسمح بمسح رسايل حد تاني بالجملة، فده اللي نقدر نعمله فعلاً.
 */

const { groupGuard } = require('../lib/group');
const guards = require('../lib/guards');

module.exports = {
  name: 'clear',
  aliases: ['تنظيف'],
  category: 'إدارة الجروبات',
  description: 'يمسح كاش الرسايل اللي البوت حافظها',
  detail:
    'البوت بيحفظ آخر الرسايل عشان .antidelete يرجّعها؛ الأمر ده بيفضّي الكاش للجروب. ' +
    'مش بيمسح رسايل من الشات نفسه لأن واتساب مش بيسمح بمسح جماعي.',
  usage: '.clear',
  examples: ['.clear'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;
    const had = guards.clearRecent(g.jid);
    reply(had ? `مسحت ${had} رسالة من كاش البوت في الجروب ده.` : 'الكاش فاضي أصلاً.');
  },
};
