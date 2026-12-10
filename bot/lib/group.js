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
 * الرقم الحقيقي (PN) لأي عضو: من قايمة الأعضاء الأول، وبعدها من خريطة
 * الـ LID ↔ PN اللي المكتبة بتحتفظ بيها (sock.getPNForLID).
 * بترجع '' لو مفيش رقم معروف.
 */
async function pnOf(sock, participants, jid) {
  const bare = bareJid(jid);
  if (!bare) return '';
  if (bare.endsWith('@s.whatsapp.net')) return bare;
  const member = findParticipant(participants, bare);
  if (member) {
    for (const form of [member.phoneNumber, member.id, member.jid]) {
      const candidate = bareJid(form);
      if (candidate && candidate.endsWith('@s.whatsapp.net')) return candidate;
    }
  }
  // حسابات البوت نفسه: الرقم موجود في الاعتماد
  const mine = accountJids(sock);
  if (mine.includes(bare)) {
    const ownPn = mine.find((jid) => jid.endsWith('@s.whatsapp.net'));
    if (ownPn) return ownPn;
  }
  try {
    let pn = null;
    if (sock && typeof sock.getPNForLID === 'function') pn = await sock.getPNForLID(bare);
    else if (
      sock &&
      sock.signalRepository &&
      sock.signalRepository.lidMapping &&
      typeof sock.signalRepository.lidMapping.getPNForLID === 'function'
    ) {
      pn = await sock.signalRepository.lidMapping.getPNForLID(bare);
    }
    const resolved = bareJid(pn);
    if (resolved && resolved.endsWith('@s.whatsapp.net')) return resolved;
  } catch {
    /* مفيش ماب للـ LID ده */
  }
  return '';
}

/**
 * شكل العرض والمنشن لعضو في أي رسالة: «@رقم» لو الرقم معروف، وإلا اسمه
 * (pushName)، وإلا اسم المستخدم من الجروب، وإلا «العضو».
 * عمره ما بيرجّع LID خام.
 */
async function memberTag(sock, participants, jid, pushName) {
  const bare = bareJid(jid);
  const pn = await pnOf(sock, participants, bare);
  if (pn) return { jid: pn, text: `@${userOf(pn)}`, mention: pn };
  const name = String(pushName || '').trim();
  if (name) return { jid: bare, text: name, mention: '' };
  const member = findParticipant(participants, bare);
  const username = member && String(member.username || '').trim();
  if (username) return { jid: bare, text: username, mention: '' };
  return { jid: bare, text: 'العضو', mention: '' };
}

/**
 * أشكال العضو اللي تتحط في mentions: الرقم والـLID مع بعض.
 * النص فيه @الرقم، فالقايمة لازم تحتوي نفس الرقم وإلا واتساب ما بيعملش منشن،
 * والـLID بيخلّي التنبيه يوصل في الجروبات اللي بقت بتتكلم LID.
 */
function mentionForms(participants, ...jids) {
  const out = new Set();
  for (const jid of jids) {
    const bare = bareJid(jid);
    if (!bare) continue;
    out.add(bare);
    const member = findParticipant(participants, bare);
    if (!member) continue;
    for (const form of [member.phoneNumber, member.id, member.jid, member.lid, member.participantAlt]) {
      const candidate = bareJid(form);
      if (candidate) out.add(candidate);
    }
  }
  return [...out];
}

/** نفس الحاجة لقايمة أعضاء (tagall مثلاً) */
async function memberTags(sock, participants, jids, pushName) {
  const out = [];
  for (const jid of jids || []) out.push(await memberTag(sock, participants, jid, pushName));
  return out;
}

/** نفس الحاجة لما يكون عندنا الرقم المخزّن بس (زي قايمة التحذيرات) */
async function memberTagByNumber(sock, participants, number) {
  const digits = String(number || '').replace(/[^0-9]/g, '');
  if (!digits) return { jid: '', text: 'العضو', mention: '' };
  const member = (participants || []).find((p) =>
    [p.id, p.lid, p.phoneNumber, p.jid].some((form) => userOf(form) === digits)
  );
  return memberTag(sock, participants, member ? member.id : `${digits}@lid`);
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
  pnOf,
  memberTag,
  memberTags,
  mentionForms,
  memberTagByNumber,
  targetOf,
  groupGuard,
};
