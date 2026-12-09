'use strict';

/**
 * مثال: بوت خارجي بيشتغل على أرقام منصة حَيدرة.
 *
 * الفكرة: المنصة مسؤولة عن كود الاقتران وملفات الاعتماد، والبوت بيفتح نفس
 * الجلسات من مجلد sessions/ ويستقبل الرسايل ويرد.
 *
 * التشغيل:
 *   node examples/my-bot.js
 *
 * شروط:
 *   - نفس قاعدة البيانات (DB_FILE) ونفس مجلد الجلسات (SESSIONS_DIR) بتوع المنصة.
 *   - haydraxbaileys متسطبة.
 */

require('dotenv').config();

const path = require('path');
const { initDb } = require('../lib/db');
const { listLinked, sessionDir } = require('../lib/session-store');
const { resolveBrowser } = require('../lib/browser-identity');

initDb(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'haydra.db'));

async function main() {
  const baileys = await import('haydraxbaileys');
  const makeWASocket = baileys.default || baileys.makeWASocket;
  const { useMultiFileAuthState, fetchLatestBaileysVersion, Browsers } = baileys;

  // هوية الجهاز لكل جلسة من الملف المحفوظ في مجلدها (نفس اللي الموقع بيستخدمه)

  // إصدار واتساب ويب: لو سبناه للمكتبة بتستخدم إصدار قديم وواتساب بيرفض الاتصال
  let version;
  try {
    version = (await fetchLatestBaileysVersion()).version;
  } catch {
    version = [2, 3000, 1058000251];
  }

  const sessions = listLinked();
  if (!sessions.length) {
    console.log('مفيش أرقام مربوطة في المنصة. اربط رقم من الموقع الأول.');
    return;
  }

  for (const session of sessions) {
    const dir = sessionDir(session.id);
    const { state, saveCreds } = await useMultiFileAuthState(dir);
    const sock = makeWASocket({
      auth: state,
      version,
      printQRInTerminal: false,
      browser: resolveBrowser({ dir, phase: 'connect', Browsers, onWarn: (msg) => console.warn(msg) }),
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
      if (update.connection === 'open') console.log(`✓ ${session.label} (+${session.phone}) متصل`);
      if (update.connection === 'close') console.log(`× ${session.label} انقطع`);
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        const text =
          (msg.message && (msg.message.conversation || (msg.message.extendedTextMessage || {}).text)) || '';
        if (!text.startsWith('.')) continue;

        const command = text.slice(1).trim().split(/\s+/)[0];
        if (command === 'ping') {
          await sock.sendMessage(msg.key.remoteJid, { text: 'pong' }, { quoted: msg });
        }
        if (command === 'menu') {
          await sock.sendMessage(msg.key.remoteJid, { text: 'الأوامر: .ping' }, { quoted: msg });
        }
      }
    });
  }
}

main().catch((err) => {
  console.error('فشل تشغيل البوت:', err.message);
  process.exit(1);
});
