'use strict';

const os = require('os');
const { uptime, size } = require('../lib/format');
const { botJid } = require('../lib/group');
const { requireDeveloper } = require('../lib/owner-guard');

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

module.exports = {
  name: 'server',
  aliases: ['السيرفر', 'سيرفر'],
  category: 'معلومات',
  description: 'حالة السيرفر اللي البوت شغال عليه (لصاحب الرقم بس)',
  detail:
    'نظام التشغيل والمعالج والذاكرة وعمر التشغيل، كلها من الجهاز نفسه بـ os. ' +
    'مفيش أي استعلام خارجي عن الـ IP أو الموقع، عشان بيانات السيرفر ما تخرجش بره.',
  usage: '.server',
  examples: ['.server'],
  async run(ctx) {
    const { sock, reply } = ctx;
    if (!requireDeveloper(ctx, reply)) return;

    const cpus = os.cpus() || [];
    const model = cpus[0] && cpus[0].model ? String(cpus[0].model).trim() : 'مش معروف';
    await sendToOwner(
      sock,
      reply,
      [
        '*السيرفر*',
        '',
        `النظام: ${os.type()} (${os.arch()})`,
        `الإصدار: ${os.release()}`,
        `المعالج: ${model}`,
        `الأنوية: ${cpus.length}`,
        `الذاكرة: ${size(process.memoryUsage().rss)} من ${size(os.totalmem())}`,
        `عمر التشغيل: ${uptime(os.uptime() * 1000)}`,
        `Node: ${process.version}`,
      ].join('\n')
    );
  },
};
