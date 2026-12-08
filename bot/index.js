'use strict';

/**
 * بوت حَيدرة — العملية اللي بتشغّل الأوامر على الأرقام المربوطة.
 * بيقرأ الجلسات من نفس قاعدة بيانات الموقع (data/haydra.db) وملفات الاعتماد من sessions/،
 * وبيتابع الجديد كل 20 ثانية عشان أي رقم تربطه من الموقع يشتغل من غير restart.
 *
 * التشغيل: npm run bot
 */

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { initDb, getDb } = require('../lib/db');
const { listLinked, sessionDir } = require('../lib/session-store');
const status = require('../lib/session-status');

const PREFIX = process.env.BOT_PREFIX || '.';
const startedAt = Date.now();

function banner() {
  const name = ['HAY', 'DRA'].join('');
  console.log(`
  ╔════════════════════════════════════════════╗
     ${name}  ·  BOT RUNTIME  v1
     © 2026 ${name} — All rights reserved
     github.com/0xBx2
  ╚════════════════════════════════════════════╝
`);
}

function loadCommands() {
  const dir = path.join(__dirname, 'commands');
  const map = new Map();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    let cmd;
    try {
      cmd = require(path.join(dir, file));
    } catch (err) {
      console.error(`  ⚠ أمر ${file} مش قادر يتحمّل، تخطيناه:`, err.message);
      continue;
    }
    if (!cmd || !cmd.name || typeof cmd.run !== 'function') continue;
    map.set(cmd.name, cmd);
    for (const alias of cmd.aliases || []) map.set(alias, cmd);
  }
  return map;
}

function extractText(message) {
  return (
    message.conversation ||
    (message.extendedTextMessage && message.extendedTextMessage.text) ||
    (message.imageMessage && message.imageMessage.caption) ||
    (message.videoMessage && message.videoMessage.caption) ||
    ''
  );
}

async function start() {
  initDb(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'haydra.db'));
  banner();

  const commands = loadCommands();
  console.log(`  الأوامر المحمّلة: ${[...new Set([...commands.values()].map((c) => c.name))].join(', ')}`);

  let baileys;
  try {
    baileys = await import('haydraxbaileys');
  } catch (err) {
    console.error('  haydraxbaileys غير متاحة — شغّل: npm install haydraxbaileys');
    console.error(' ', err.message);
    process.exit(1);
  }

  const makeWASocket = baileys.default || baileys.makeWASocket;
  const { useMultiFileAuthState } = baileys;

  const active = new Map(); // sessionId -> socket

  async function connect(session) {
    const dir = sessionDir(session.id);
    if (!fs.existsSync(dir)) {
      console.log(`  تخطي ${session.label}: ملفات الجلسة مش موجودة في ${dir}`);
      return;
    }

    const { state, saveCreds } = await useMultiFileAuthState(dir);
    const sock = makeWASocket({
      auth: state,
      printQRInTerminal: false,
      browser: ['Haydra', 'Chrome', '1.0.0'],
    });

    active.set(session.id, sock);
    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
      if (update.connection === 'open') {
        console.log(`  ✓ ${session.label} (+${session.phone}) متصل`);
        status.markConnected(session.id, session.phone);
      }
      if (update.connection === 'close') {
        console.log(`  × ${session.label} انقطع`);
        active.delete(session.id);
        status.markDisconnected(session.id, 'الاتصال اتقفل');
      }
    });

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        if (!msg.message || msg.key.fromMe) continue;
        const text = extractText(msg.message).trim();
        if (!text.startsWith(PREFIX)) continue;

        const [rawName, ...args] = text.slice(PREFIX.length).split(/\s+/);
        const command = commands.get((rawName || '').toLowerCase());
        if (!command) continue;

        const reply = (body) => sock.sendMessage(msg.key.remoteJid, { text: body }, { quoted: msg });
        try {
          await command.run({ sock, msg, args, text, reply, commands, prefix: PREFIX, startedAt });
        } catch (err) {
          console.error('  خطأ في الأمر:', command.name, err.message);
          reply('حصل خطأ وأنا بنفّذ الأمر، جرّب تاني.');
        }
      }
    });

    console.log(`  تشغيل ${session.label} (+${session.phone})…`);
  }

  // يزامن قائمة الأرقام المتصلة مع اللي شغال فعليًا
  async function sync() {
    const linked = listLinked();
    const ids = new Set(linked.map((s) => s.id));

    for (const session of linked) {
      if (!active.has(session.id)) {
        await connect(session).catch((err) => console.error('  فشل تشغيل جلسة:', err.message));
      }
    }

    for (const [id, sock] of active) {
      if (ids.has(id)) continue;
      try {
        sock.end?.(undefined);
      } catch {
        /* مقفول أصلًا */
      }
      active.delete(id);
      status.markDisconnected(id, 'الجلسة اتشالت من المنصة');
      console.log('  وقفنا جلسة اتشالت من المنصة:', id);
    }
  }

  await sync();
  setInterval(sync, 20 * 1000);

  // نبضة كل ٣٠ ثانية: من غيرها "متصل الآن" في لوحة التحكم تبقى حالة قديمة
  setInterval(() => {
    for (const [id, sock] of active) {
      if (sock && sock.user) status.markConnected(id, sock.user.id ? String(sock.user.id).split(':')[0] : null);
      else status.markConnected(id);
    }
  }, 30 * 1000).unref?.();

  const count = getDb().prepare("SELECT COUNT(*) AS n FROM wa_sessions WHERE status = 'linked'").get().n;
  if (!count) console.log('  مفيش أرقام مربوطة دلوقتي — البوت هيستنى أي رقم جديد من الموقع.');
}

start().catch((err) => {
  console.error('فشل تشغيل البوت:', err);
  process.exit(1);
});
