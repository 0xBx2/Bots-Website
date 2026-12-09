'use strict';

const { groupGuard } = require('../lib/group');

/** 1712345678 (ثواني) → 2024-04-05 */
function dateOf(seconds) {
  const n = Number(seconds);
  if (!n) return 'مش معروف';
  return new Date(n * 1000).toISOString().slice(0, 10);
}

module.exports = {
  name: 'groupinfo',
  aliases: ['معلومات-الجروب'],
  category: 'إدارة الجروبات',
  description: 'معلومات عن الجروب',
  detail: 'بيعرض اسم الجروب والوصف وعدد الأعضاء والأدمنة وتاريخ الإنشاء وهل الإرسال للأدمنة بس — كله من بيانات واتساب نفسها.',
  usage: '.groupinfo',
  examples: ['.groupinfo'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf, needBotAdmin: false });
    if (!g) return;
    const meta = g.meta || {};
    const admins = g.participants.filter((p) => p.admin === 'admin' || p.admin === 'superadmin');
    const desc = String(meta.desc || '').trim();
    reply(
      [
        '*معلومات الجروب*',
        '',
        `الاسم: ${meta.subject || '—'}`,
        `الأعضاء: ${g.participants.length}`,
        `الأدمنة: ${admins.length}`,
        `تاريخ الإنشاء: ${dateOf(meta.creation)}`,
        `الإرسال: ${meta.announce ? 'الأدمنة بس' : 'كل الأعضاء'}`,
        `الوصف: ${desc ? desc.slice(0, 300) : 'مفيش'}`,
      ].join('\n')
    );
  },
};
