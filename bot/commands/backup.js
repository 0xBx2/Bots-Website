'use strict';

/**
 * .backup — نسخة احتياطية من ملفات data (الإعدادات والعدّادات) كملف tar.gz.
 * لصاحب الرقم بس، لأن الملف فيه إعدادات كل الجروبات.
 */

const path = require('path');
const { backupDataDir } = require('../lib/backup');
const { botJid } = require('../lib/group');
const { requireDeveloper } = require('../lib/owner-guard');

function dataDir() {
  const dbFile = process.env.DB_FILE || path.join(__dirname, '..', '..', 'data', 'haydra.db');
  return path.dirname(path.resolve(dbFile));
}

module.exports = {
  name: 'backup',
  aliases: ['نسخة'],
  category: 'أساسي',
  description: 'نسخة احتياطية من ملفات data',
  detail:
    'بيجمع كل ملفات .json اللي في data (إعدادات الجروبات، البادئة، العدّادات) في ملف tar.gz واحد ويبعته. ' +
    'قاعدة البيانات نفسها مش بتتحط جواه. الملف بيتبعت في الخاص (رسائل لنفسك) مش في الشات اللي كتبت فيه.',
  usage: '.backup',
  examples: ['.backup'],
  async run(ctx) {
    const { sock, msg, reply } = ctx;
    if (!requireDeveloper(ctx, reply)) return;
    const res = backupDataDir(dataDir());
    if (!res.ok) {
      reply(res.error);
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    // النسخة فيها إعدادات كل الجروبات، فبتروح لصاحب الرقم في الخاص بس
    const target = botJid(sock);
    if (!target) {
      reply('مش عارف أبعتلك في الخاص — اكتب الأمر من شات «الرسائل لنفسك».');
      return;
    }
    try {
      await sock.sendMessage(target, {
        document: res.buffer,
        mimetype: 'application/gzip',
        fileName: `haydra-backup-${stamp}.tar.gz`,
      });
      reply('النسخة اتبعتتلك في الخاص (رسائل لنفسك).');
    } catch (err) {
      reply(`مش قادر أبعت النسخة: ${String(err.message || '').slice(0, 100)}`);
    }
  },
};
