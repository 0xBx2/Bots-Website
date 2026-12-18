'use strict';

const { getDb } = require('../../lib/db');
const { uptime, size } = require('../lib/format');
const { requireDeveloper } = require('../lib/owner-guard');
const { botJid } = require('../lib/group');

/** بيبعت الكارت لصاحب الرقم في الخاص بدل الشات اللي كتب فيه */
async function sendToOwner(sock, reply, text) {
  const target = botJid(sock);
  if (!target) {
    reply('مش عارف أبعتلك في الخاص — اكتب الأمر من شات «الرسائل لنفسك».');
    return;
  }
  try {
    await sock.sendMessage(target, { text });
    reply('بعتهالك في الخاص (رسائل لنفسك).');
  } catch {
    reply('مش قادر أبعتلك في الخاص — جرّب من شات «الرسائل لنفسك».');
  }
}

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
  async run(ctx) {
    const { sock, reply } = ctx;
    if (!requireDeveloper(ctx, reply)) return;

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

    await sendToOwner(
      sock,
      reply,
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
