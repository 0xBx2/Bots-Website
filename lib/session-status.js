'use strict';

/**
 * حالة الاتصال الحقيقية لكل رقم.
 * البوت (أو الموقع وهو بيربط) بيكتب ملف صغير جوه مجلد الجلسة:
 *   sessions/<id>/status.json  →  { connected, phone, reason, at }
 * ولازم يكتب نبضة كل نص دقيقة وهو متصل، عشان "متصل الآن" تبقى معلومة حقيقية
 * مش حالة قديمة سايبة على الديسك.
 */

const fs = require('fs');
const path = require('path');
const { sessionsDir } = require('./session-store');

const LIVE_MS = 90 * 1000; // أقدم من كده معناها البوت مش بيبعت نبض

function statusPath(id) {
  return path.join(sessionsDir(), id, 'status.json');
}

function read(id) {
  try {
    return JSON.parse(fs.readFileSync(statusPath(id), 'utf8'));
  } catch {
    return null;
  }
}

function write(id, patch) {
  try {
    const file = statusPath(id);
    // الجلسة اللي اتشالت ملفاتها ما ينفعش نعيد إنشاء مجلدها بحالة قديمة
    if (!fs.existsSync(path.dirname(file))) return;
    const prev = read(id) || {};
    fs.writeFileSync(file, JSON.stringify({ ...prev, ...patch, at: Date.now() }));
  } catch (err) {
    console.warn('[status] مش قادر أكتب حالة الجلسة:', err.message);
  }
}

function markConnected(id, phone = null) {
  write(id, { connected: true, phone, reason: null });
}

function markDisconnected(id, reason = null) {
  write(id, { connected: false, reason });
}

/** حالة مقروءة للواجهة: connected بمعنى "فيه نبضة حديثة". */
function live(id) {
  const row = read(id);
  if (!row) return { connected: false, at: null, reason: 'مفيش نبضة من البوت' };
  const age = Date.now() - Number(row.at || 0);
  if (!row.connected) return { connected: false, at: row.at || null, reason: row.reason || null };
  if (age > LIVE_MS) return { connected: false, at: row.at || null, reason: 'البوت واقف أو مش بيبعت نبض' };
  return { connected: true, at: row.at || null, reason: null };
}

module.exports = { read, live, markConnected, markDisconnected, LIVE_MS, statusPath };
