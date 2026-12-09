'use strict';

/**
 * .backup — نسخة احتياطية من ملفات data (الإعدادات والعدّادات) كملف tar.gz.
 * لصاحب الرقم بس، لأن الملف فيه إعدادات كل الجروبات.
 */

const path = require('path');
const { backupDataDir } = require('../lib/backup');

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
    'قاعدة البيانات نفسها مش بتتحط جواه.',
  usage: '.backup',
  examples: ['.backup'],
  async run({ sock, msg, reply, fromSelf }) {
    if (!fromSelf) {
      reply('الأمر ده لصاحب الرقم بس.');
      return;
    }
    const res = backupDataDir(dataDir());
    if (!res.ok) {
      reply(res.error);
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    try {
      await sock.sendMessage(
        msg.key.remoteJid,
        { document: res.buffer, mimetype: 'application/gzip', fileName: `haydra-backup-${stamp}.tar.gz` },
        { quoted: msg }
      );
    } catch (err) {
      reply(`مش قادر أبعت النسخة: ${String(err.message || '').slice(0, 100)}`);
    }
  },
};
