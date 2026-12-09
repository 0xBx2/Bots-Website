'use strict';

/**
 * أدوات مشتركة لأوامر الجروبات: التأكد إن الأمر في جروب، ومين الأدمن،
 * ومين الطرف المقصود (منشن أو رد أو رقم)، والبوت نفسه أدمن ولا لأ.
 */

/** 2010...:12@s.whatsapp.net → 2010...@s.whatsapp.net */
function bareJid(jid) {
  if (!jid) return '';
  const [user, server] = String(jid).split('@');
  return (String(user || '').split(':')[0] || '') + (server ? '@' + server : '');
}

/** الجزء الرقمي من الـ jid */
function userOf(jid) {
  return bareJid(jid).split('@')[0] || '';
}

/** jid البوت نفسه من بيانات الاعتماد */
function botJid(sock) {
  const me =
    (sock && sock.authState && sock.authState.creds && sock.authState.creds.me) || (sock && sock.user) || {};
  return bareJid(me.id || me.lid || '');
}

/** العضو بأي شكل من الأشكال (id أو phoneNumber أو jid) */
function findParticipant(participants, jid) {
  const user = userOf(jid);
  if (!user) return null;
  return (
    participants.find((p) => userOf(p.id) === user || userOf(p.phoneNumber) === user || userOf(p.jid) === user) ||
    null
  );
}

/** أدمن أو مشرف عام؟ */
function isAdmin(participants, jid) {
  const member = findParticipant(participants, jid);
  return !!member && (member.admin === 'admin' || member.admin === 'superadmin');
}

/** الطرف المقصود: منشن، وبعده الرد، وبعده رقم مكتوب */
function targetOf(msg, args) {
  const info =
    (msg && msg.message && msg.message.extendedTextMessage && msg.message.extendedTextMessage.contextInfo) || {};
  if (Array.isArray(info.mentionedJid) && info.mentionedJid.length) return bareJid(info.mentionedJid[0]);
  if (info.participant) return bareJid(info.participant);
  const digits = String((args && args[0]) || '').replace(/[^0-9]/g, '');
  return digits.length >= 8 ? `${digits}@s.whatsapp.net` : '';
}

/**
 * بوابة أوامر الجروبات: جروب + اللي بعته أدمن + البوت أدمن (لو الأمر محتاج كده).
 * بترجع بيانات الجروب لو كله تمام، أو null بعد ما ترد بالسبب.
 */
async function groupGuard({ sock, msg, reply, fromSelf, needBotAdmin = true }) {
  const jid = (msg && msg.key && msg.key.remoteJid) || '';
  if (!jid.endsWith('@g.us')) {
    await reply('الأمر ده للجروبات بس.');
    return null;
  }
  let meta;
  try {
    meta = await sock.groupMetadata(jid);
  } catch (err) {
    await reply('مش قادر أجيب بيانات الجروب، جرّب تاني.');
    return null;
  }
  const participants = (meta && meta.participants) || [];
  const sender = (msg.key && (msg.key.participant || msg.key.participantAlt)) || '';
  if (!fromSelf && !isAdmin(participants, sender)) {
    await reply('الأمر ده للأدمن بس.');
    return null;
  }
  if (needBotAdmin && !isAdmin(participants, botJid(sock))) {
    await reply('لازم أكون أدمن في الجروب عشان أعمل كده.');
    return null;
  }
  return { jid, meta, participants, sender };
}

module.exports = { bareJid, userOf, botJid, findParticipant, isAdmin, targetOf, groupGuard };
