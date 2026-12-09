'use strict';

/** .topmembers — أكتر الأعضاء اللي بيبعتوا في الجروب */

const { groupGuard } = require('../lib/group');
const topmembers = require('../lib/topmembers');

module.exports = {
  name: 'topmembers',
  aliases: ['أنشط_الأعضاء'],
  category: 'إدارة الجروبات',
  description: 'أكتر الأعضاء كلامًا في الجروب',
  detail:
    'بيعدّ رسايل الأعضاء من وقت تشغيل البوت (العدّاد في الذاكرة بس ومش بيتحفظ على الديسك)، ' +
    'وبيعرض أعلى ١٠.',
  usage: '.topmembers',
  examples: ['.topmembers'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;
    const list = topmembers.top(g.jid, 10);
    if (!list.length) {
      reply('لسه مفيش رسايل متسجلة في الجروب ده من وقت ما البوت اشتغل.');
      return;
    }
    reply(`أنشط الأعضاء:\n${list.map((x, i) => `${i + 1}. +${x.user} — ${x.count} رسالة`).join('\n')}`);
  },
};
