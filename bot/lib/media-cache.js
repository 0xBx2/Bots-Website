'use strict';

/**
 * آخر صورة وآخر صوت بعتهم كل واحد في الشات — عشان أمر .soundsticker
 * يقدر يجمع صورة مع صوت من رسالتين مختلفتين.
 *
 * كله في الذاكرة بس: مفيش أي حاجة بتتكتب على الديسك، والقديم بيتشال لوحده.
 */

const TTL = 15 * 60 * 1000; // ربع ساعة
const MAX = 400; // أقصى عدد مدخلات محفوظة

const store = new Map(); // "chat|sender" → { image, video, audio, at }

/** نوع الميديا في رسالة (بعد فك أي غلاف) */
function kindOf(message) {
  const node = (message && message.message) || {};
  const inner =
    (node.ephemeralMessage && node.ephemeralMessage.message) ||
    (node.viewOnceMessage && node.viewOnceMessage.message) ||
    (node.viewOnceMessageV2 && node.viewOnceMessageV2.message) ||
    node;
  if (inner.imageMessage) return 'image';
  if (inner.videoMessage) return 'video';
  if (inner.audioMessage) return 'audio';
  if (inner.documentMessage) {
    const mime = String(inner.documentMessage.mimetype || '');
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('audio/')) return 'audio';
    if (mime.startsWith('video/')) return 'video';
  }
  return null;
}

function keyOf(msg) {
  const jid = (msg && msg.key && msg.key.remoteJid) || '';
  const sender = (msg && msg.key && (msg.key.participant || msg.key.participantAlt)) || jid;
  return `${jid}|${sender}`;
}

/** بنحفظ آخر ميديا جت من كل واحد */
function remember(msg) {
  const kind = kindOf(msg);
  if (!kind) return;
  const key = keyOf(msg);
  const entry = store.get(key) || { at: Date.now() };
  entry[kind] = msg;
  entry.at = Date.now();
  store.set(key, entry);
  if (store.size > MAX) {
    // بنشيل أقدم واحد
    let oldestKey = null;
    let oldestAt = Infinity;
    for (const [k, v] of store) {
      if (v.at < oldestAt) {
        oldestAt = v.at;
        oldestKey = k;
      }
    }
    if (oldestKey) store.delete(oldestKey);
  }
}

/** بيرجّع آخر ميديا من نوع معيّن (أو أول نوع موجود من القايمة) */
function take(msg, kinds) {
  const key = keyOf(msg);
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > TTL) {
    store.delete(key);
    return null;
  }
  for (const kind of [].concat(kinds)) {
    if (entry[kind]) return { kind, msg: entry[kind] };
  }
  return null;
}

function clear() {
  store.clear();
}

module.exports = { remember, take, kindOf, clear };
