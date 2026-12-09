'use strict';

/** .mediafire — تنزيل ملف من لينك ميديافاير */

const { downloadMediafire } = require('../lib/mediafire');
const { startWait } = require('../lib/wait');

module.exports = {
  name: 'mediafire',
  aliases: ['ميديافاير'],
  category: 'معلومات',
  description: 'ينزّل ملف من ميديافاير',
  detail:
    'ابعت لينك ميديافاير بعد الأمر. البوت بيقرا الصفحة ويجيب لينك التنزيل المباشر وينزّل الملف ' +
    '(حد أقصى ٦٠ ميجا) — كله https عادي من غير أي API.',
  usage: '.mediafire اللينك',
  examples: ['.mediafire https://www.mediafire.com/file/xxxx/file.zip'],
  quota: 'downloads',
  async run({ sock, msg, args, reply }) {
    const url = String((args && args[0]) || '').trim();
    if (!/^https?:\/\//i.test(url)) {
      reply('ابعت لينك ميديافاير بعد الأمر.');
      return;
    }
    // ⏳ على رسالة المستخدم بدل نص الانتظار — بيتحوّل ✅ لما الملف يتبعت، وبيتشال لو فشلنا
    const wait = await startWait(sock, msg);
    try {
      const res = await downloadMediafire(url);
      if (!res.ok) {
        reply(res.error);
        return;
      }
      try {
        await sock.sendMessage(
          msg.key.remoteJid,
          { document: res.buffer, mimetype: 'application/octet-stream', fileName: res.fileName },
          { quoted: msg }
        );
      await wait.ok();
      } catch (err) {
        reply(`نزّلت الملف بس مش قادر أبعته: ${String(err.message || '').slice(0, 100)}`);
      }
    } finally {
      await wait.cancel();
    }
  },
};
