'use strict';

/**
 * عدّاد رسايل الأعضاء لكل جروب — لأمر .topmembers.
 * كله في الذاكرة وبسقف، عشان البوت على بانل صغير: مفيش أي كتابة على الديسك.
 */

const MAX_GROUPS = 60; // أقصى عدد جروبات بنعدّها
const MAX_MEMBERS = 300; // أقصى عدد أعضاء لكل جروب

const groups = new Map(); // jid → Map(number → count)

function remember(msg) {
  const jid = (msg && msg.key && msg.key.remoteJid) || '';
  if (!jid.endsWith('@g.us')) return;
  if (msg.key.fromMe) return;
  const sender = String((msg.key.participant || msg.key.participantAlt || '').split('@')[0] || '').split(':')[0];
  if (!sender) return;

  let members = groups.get(jid);
  if (!members) {
    if (groups.size >= MAX_GROUPS) groups.delete(groups.keys().next().value);
    members = new Map();
    groups.set(jid, members);
  }
  if (!members.has(sender) && members.size >= MAX_MEMBERS) return;
  members.set(sender, (members.get(sender) || 0) + 1);
}

/** أعلى N أعضاء في الجروب */
function top(jid, limit = 10) {
  const members = groups.get(jid);
  if (!members) return [];
  return [...members.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([user, count]) => ({ user, count }));
}

function reset() {
  groups.clear();
}

module.exports = { remember, top, reset };
