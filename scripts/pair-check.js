#!/usr/bin/env node
'use strict';

/**
 * فحص اقتران مستقل عن الموقع — بيشغّل مكتبة haydraxbaileys لوحدها.
 *
 * التشغيل:  node scripts/pair-check.js 201012345678
 *
 * بيطبع كل خطوة: الاتصال، وصول الـ ref من واتساب، الكود، وبعدها نتيجة إدخال
 * الكود على الموبايل. لو الكود هنا كمان مش بيربط، المشكلة في المكتبة أو في
 * الرقم. لو هنا بيربط والموقع لأ، المشكلة في الموقع.
 *
 * مبيلمسش جلسات الموقع: بيشتغل على مجلد مؤقت وبيمسحه في الآخر.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const WAIT_MS = 150 * 1000;

async function main() {
  const digits = String(process.argv[2] || '')
    .replace(/[^\d]/g, '')
    .replace(/^0+/, '');
  if (!/^[1-9]\d{7,14}$/.test(digits)) {
    console.error('اكتب الرقم بالصيغة الدولية بدون + وبدون 0 في الأول. مثال: 201012345678');
    process.exit(1);
  }

  let mod;
  try {
    mod = await import('haydraxbaileys');
  } catch (err) {
    console.error('haydraxbaileys مش متسطبة:', err.message);
    process.exit(1);
  }
  const makeWASocket = mod.default || mod.makeWASocket;
  const { useMultiFileAuthState, fetchLatestBaileysVersion } = mod;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'haydra-pair-check-'));
  const started = Date.now();
  const stamp = () => ((Date.now() - started) / 1000).toFixed(1) + 's';

  let version;
  try {
    const latest = await fetchLatestBaileysVersion();
    version = latest.version;
    console.log(`[${stamp()}] إصدار واتساب ويب: ${version.join('.')}`);
  } catch {
    console.log(`[${stamp()}] مش قادر أجيب آخر إصدار — هستخدم الافتراضي`);
  }

  const { state, saveCreds } = await useMultiFileAuthState(dir);
  const sock = makeWASocket({
    auth: state,
    version,
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    // واتساب بيرفض اسم نظام تشغيل مش معروف وقت الاقتران (bad-request)،
    // فبنستخدم نظام حقيقي زي اللي الموقع بيستخدمه
    browser: ['Ubuntu', 'Chrome', '22.04.4'],
  });

  sock.ev.on('creds.update', saveCreds);

  let asked = false;
  let finished = false;

  function finish(code, note) {
    if (finished) return;
    finished = true;
    console.log(`[${stamp()}] ${note}`);
    try {
      sock.end(undefined);
    } catch {
      /* مقفول أصلًا */
    }
    setTimeout(() => {
      fs.rmSync(dir, { recursive: true, force: true });
      process.exit(code);
    }, 500);
  }

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (connection) console.log(`[${stamp()}] الاتصال: ${connection}`);

    if (qr && !asked) {
      asked = true;
      console.log(`[${stamp()}] واتساب بعت الـ ref — إحنا في مرحلة التسجيل`);
      try {
        const code = await sock.requestPairingCode(digits);
        console.log(`[${stamp()}] الكود: ${code}`);
        console.log(`[${stamp()}] الرقم اللي اتبعت: ${digits}@s.whatsapp.net`);
        console.log(
          `[${stamp()}] افتح واتساب على الرقم ده: الإعدادات ← الأجهزة المرتبطة ← ربط برقم الهاتف ← اكتب الكود (خلال دقيقتين)`
        );
      } catch (err) {
        finish(2, 'فشل طلب الكود: ' + err.message);
      }
    }

    if (connection === 'open') {
      finish(0, 'تم الربط ✓ — المكتبة شغالة، المشكلة في الموقع أو في التوقيت');
    }

    if (connection === 'close') {
      const statusCode =
        lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
          ? lastDisconnect.error.output.statusCode
          : null;
      const reason = (lastDisconnect && lastDisconnect.error && lastDisconnect.error.message) || 'من غير سبب';
      finish(3, `الاتصال اتقفل (code ${statusCode}): ${reason}`);
    }
  });

  setTimeout(() => finish(4, 'خلص الوقت (150 ثانية) من غير ربط — الكود مات أو ما اتكتبش'), WAIT_MS);
}

main().catch((err) => {
  console.error('الفحص وقع:', err);
  process.exit(1);
});
