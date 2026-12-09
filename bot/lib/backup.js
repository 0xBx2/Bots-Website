'use strict';

/**
 * نسخة احتياطية من ملفات data (الإعدادات والعدّادات) في ملف tar.gz واحد.
 * بنكتب tar بنفسنا (بسيط) وبنضغطه بـ zlib — مفيش أي مكتبة زيادة.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/** ملف tar لملف واحد */
function tarHeader(name, size) {
  const header = Buffer.alloc(512);
  header.write(name.slice(0, 99), 0, 'utf8');
  header.write('0000644\0', 100, 'ascii'); // الصلاحيات
  header.write('0000000\0', 108, 'ascii'); // المالك
  header.write('0000000\0', 116, 'ascii'); // المجموعة
  header.write(size.toString(8).padStart(11, '0') + '\0', 124, 'ascii');
  header.write(Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0', 136, 'ascii');
  header.write('        ', 148, 'ascii'); // مسافات للـ checksum
  header.write('0', 156, 'ascii'); // ملف عادي
  header.write('ustar\0', 257, 'ascii');
  header.write('00', 263, 'ascii');
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
  return header;
}

function pad(buffer) {
  const rest = buffer.length % 512;
  return rest === 0 ? buffer : Buffer.concat([buffer, Buffer.alloc(512 - rest)]);
}

/**
 * بياخد مجلد data ويرجّع Buffer فيه tar.gz لملفات .json بس.
 * (قاعدة البيانات نفسها مش بتتحط — بتتقفل وقت التشغيل وممكن تكون كبيرة)
 */
function defaultDataDir() {
  const dbFile = process.env.DB_FILE || path.join(__dirname, '..', '..', 'data', 'haydra.db');
  return path.dirname(path.resolve(dbFile));
}

function backupDataDir(dataDir) {
  dataDir = dataDir || defaultDataDir();
  const files = [];
  let entries = [];
  try {
    entries = fs.readdirSync(dataDir);
  } catch {
    return { ok: false, error: 'مفيش مجلد data أقراه.' };
  }
  for (const name of entries) {
    if (!name.endsWith('.json')) continue;
    try {
      const full = path.join(dataDir, name);
      const stat = fs.statSync(full);
      if (!stat.isFile() || stat.size > 4 * 1024 * 1024) continue;
      files.push({ name, buffer: fs.readFileSync(full) });
    } catch {
      /* ملف مش مقروء — بنعديه */
    }
  }
  if (!files.length) return { ok: false, error: 'مفيش ملفات إعدادات أضمّها.' };

  const parts = [];
  for (const file of files) {
    parts.push(tarHeader(file.name, file.buffer.length));
    parts.push(pad(file.buffer));
  }
  parts.push(Buffer.alloc(1024)); // نهاية الأرشيف
  const tar = Buffer.concat(parts);
  return { ok: true, buffer: zlib.gzipSync(tar, { level: 9 }), count: files.length };
}

module.exports = { backupDataDir };
