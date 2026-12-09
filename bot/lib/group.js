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

/**
 * كل أشكال نفس الحساب: الرقم (PN) والـ LID.
 *
 * واتساب بقى بيبعت جروبات كتير بالـ LID: العضو بيظهر 2659...@lid، والرسالة
 * بتوصل participant = LID وparticipantAlt = الرقم. المكتبة بتحط الاتنين في
 * creds.me (id = الرقم، lid = الـ LID)، فالمقارنة لازم تبقى على الاتنين —
 * وإلا كل فحص أدمن بيفشل في جروبات الـ LID.
 */
function accountJids(sock, creds) {
  const me =
    (creds && creds.me) ||
    (sock && sock.authState && sock.authState.creds && sock.authState.creds.me) ||
    (sock && sock.user) ||
    {};
  const forms = new Set();
  for (const value of [me.id, me.lid, sock && sock.user && sock.user.id, sock && sock.user && sock.user.lid]) {
    const bare = bareJid(value);
    if (bare) forms.add(bare);
  }
  return [...forms];
}

/** أشكال اللي بعت الرسالة: participant (ممكن LID) وparticipantAlt (ممكن الرقم) */
function senderJids(msg) {
  const key = (msg && msg.key) || {};
  const forms = new Set();
  for (const value of [key.participant, key.participantAlt, key.participantPn, key.participantLid, key.remoteJidAlt]) {
    const bare = bareJid(value);
    if (bare && !bare.endsWith('@g.us')) forms.add(bare);
  }
  return [...forms];
}

/** jid البوت نفسه من بيانات الاعتماد (الرقم لو موجود) */
function botJid(sock, creds) {
  const forms = accountJids(sock, creds);
  return forms.find((jid) => jid.endsWith('@s.whatsapp.net')) || forms[0] || '';
}

/** العضو بأي شكل من الأشكال (id أو lid أو phoneNumber أو jid) — بيقبل jid واحد أو أكتر */
function findParticipant(participants, jids) {
  const wanted = new Set((Array.isArray(jids) ? jids : [jids]).map(bareJid).filter(Boolean));
  if (!wanted.size || !Array.isArray(participants)) return null;
  return (
    participants.find((p) => {
      if (!p) return false;
      return [p.id, p.lid, p.phoneNumber, p.jid, p.participantAlt].some((form) => {
        const bare = bareJid(form);
        return !!bare && wanted.has(bare);
      });
    }) || null
  );
}

/** أدمن أو مشرف عام؟ بيقبل jid واحد أو قايمة أشكال */
function isAdmin(participants, jids) {
  const member = findParticipant(participants, jids);
  return !!member && (member.admin === 'admin' || member.admin === 'superadmin');
}

/** البوت نفسه أدمن هنا؟ بالرقم وبالـ LID */
function isBotAdmin(participants, sock, creds) {
  return isAdmin(participants, accountJids(sock, creds));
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
  const senders = senderJids(msg);
  if (!fromSelf && !isAdmin(participants, senders.length ? senders : sender)) {
    await reply('الأمر ده للأدمن بس.');
    return null;
  }
  if (needBotAdmin && !isBotAdmin(participants, sock)) {
    await reply('لازم أكون أدمن في الجروب عشان أعمل كده.');
    return null;
  }
  return { jid, meta, participants, sender, senders };
}

module.exports = {
  bareJid,
  userOf,
  botJid,
  accountJids,
  senderJids,
  findParticipant,
  isAdmin,
  isBotAdmin,
  targetOf,
  groupGuard,
};
