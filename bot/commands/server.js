'use strict';

const os = require('os');
const { uptime, size } = require('../lib/format');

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
  async run({ reply, fromSelf }) {
    if (!fromSelf) return reply('الأمر ده لصاحب الرقم بس.');

    const cpus = os.cpus() || [];
    const model = cpus[0] && cpus[0].model ? String(cpus[0].model).trim() : 'مش معروف';
    reply(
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
