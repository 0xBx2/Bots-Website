'use strict';

/**
 * بوت حَيدرة — العملية اللي بتشغّل الأوامر على الأرقام المربوطة.
 * بيقرأ الجلسات من نفس قاعدة بيانات الموقع (data/haydra.db) وملفات الاعتماد من sessions/.
 *
 * التشغيل: npm run bot
 */

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { initDb, getDb } = require('../lib/db');

const PREFIX = process.env.BOT_PREFIX || '.';
const SESSIONS_DIR = process.env.SESSIONS_DIR || path.join(__dirname, '..', 'sessions');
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
    const cmd = require(path.join(dir, file));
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

  const rows = getDb().prepare("SELECT * FROM wa_sessions WHERE status = 'linked'").all();
  if (!rows.length) {
    console.log('  مفيش أرقام مربوطة في قاعدة البيانات — اربط رقم من الموقع الأول.');
    return;
  }

  for (const session of rows) {
    const dir = path.join(SESSIONS_DIR, session.id);
    if (!fs.existsSync(dir)) {
      console.log(`  تخطي ${session.label}: ملفات الجلسة مش موجودة في ${dir}`);
      continue;
    }

    const { state, saveCreds } = await useMultiFileAuthState(dir);
    const sock = makeWASocket({
      auth: state,
      printQRInTerminal: false,
      browser: ['Haydra', 'Chrome', '1.0.0'],
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
      if (update.connection === 'open') console.log(`  ✓ ${session.label} (+${session.phone}) متصل`);
      if (update.connection === 'close') console.log(`  × ${session.label} انقطع`);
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
}

start().catch((err) => {
  console.error('فشل تشغيل البوت:', err);
  process.exit(1);
});
