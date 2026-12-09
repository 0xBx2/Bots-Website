'use strict';

const { getDb } = require('../../lib/db');
const { uptime, size } = require('../lib/format');

/** عدد من قاعدة البيانات — لو الاستعلام فشل بنرجّع 0 بدل ما الأمر يقع */
function count(db, sql) {
  try {
    const row = db.prepare(sql).get();
    return Number(row && row.n) || 0;
  } catch {
    return 0;
  }
}

module.exports = {
  name: 'stat',
  aliases: ['إحصائيات', 'احصائيات', 'ستات'],
  category: 'معلومات',
  description: 'أرقام سريعة عن البوت والمنصة (لصاحب الرقم بس)',
  detail:
    'عدد الجروبات من واتساب نفسه، وعدد الأرقام المربوطة وحسابات الموقع من قاعدة البيانات المحلية، ' +
    'وعمر التشغيل والذاكرة من العملية نفسها. مفيش أي خدمة خارجية بتتحسب هنا.',
  usage: '.stat',
  examples: ['.stat'],
  async run({ sock, reply, fromSelf }) {
    if (!fromSelf) return reply('الأمر ده لصاحب الرقم بس.');

    let groups = null;
    try {
      const all = await sock.groupFetchAllParticipating();
      groups = Object.keys(all || {}).length;
    } catch {
      groups = null;
    }

    let accounts = 0;
    let linked = 0;
    try {
      const db = getDb();
      accounts = count(db, 'SELECT COUNT(*) AS n FROM users');
      linked = count(db, "SELECT COUNT(*) AS n FROM wa_sessions WHERE status = 'linked'");
    } catch {
      // قاعدة البيانات مش جاهزة — بنسيب الأرقام صفر
    }

    reply(
      [
        '*إحصائيات*',
        '',
        `الجروبات: ${groups === null ? 'مش عارف دلوقتي' : groups}`,
        `الأرقام المربوطة: ${linked}`,
        `حسابات الموقع: ${accounts}`,
        `عمر التشغيل: ${uptime(process.uptime() * 1000)}`,
        `الذاكرة: ${size(process.memoryUsage().rss)}`,
      ].join('\n')
    );
  },
};
