'use strict';

/**
 * حراس الجروبات — كلهم بيمرّوا من هنا في مكان واحد.
 *
 * antilink     يمسح أي لينك
 * antidelete   يرجّع أي رسالة حد مسحها
 * anticontact  يمسح أي جهة اتصال تتبعت
 * filter       يمسح كلمات ممنوعة + بيحذّر
 * warn         التحذيرات بتوصل لطرد بعد حد معيّن
 * mute         البوت ساكت في الجروب
 *
 * كلهم بيتقروا من bot/lib/groupsettings.js (data/groupsettings.json).
 * لو البوت مش أدمن مش بيقدر يمسح — بيسجّل في اللوج وبيكلّم الجروب مرة كل نص ساعة.
 */

const { bareJid, userOf, botJid, isAdmin } = require('./group');
const settings = require('./groupsettings');

// لينك واتساب أو أي رابط
const LINK_RE = /(https?:\/\/|www\.|chat\.whatsapp\.com|wa\.me\/)/i;

const RECENT_MAX = 200; // أقصى رسائل محفوظة لكل جروب
const RECENT_TTL = 30 * 60 * 1000; // بنحتفظ بيها نص ساعة بس
const META_TTL = 60 * 1000; // بيانات الجروب بتتحدّث كل دقيقة
const NOTICE_EVERY = 30 * 60 * 1000; // تحذير «مش أدمن» مرة كل نص ساعة

const recent = new Map(); // jid → [{ key, message, at }]
const metaCache = new Map(); // jid → { meta, at }
const noticeAt = new Map(); // jid → وقت آخر تحذير

/** الرسالة من غير أي غلاف (مشاهدة مرة واحدة / مؤقتة) */
function unwrap(message) {
  let node = message || {};
  for (let i = 0; i < 3; i += 1) {
    const inner =
      (node.ephemeralMessage && node.ephemeralMessage.message) ||
      (node.viewOnceMessage && node.viewOnceMessage.message) ||
      (node.viewOnceMessageV2 && node.viewOnceMessageV2.message) ||
      (node.viewOnceMessageV2Extension && node.viewOnceMessageV2Extension.message) ||
      (node.documentWithCaptionMessage && node.documentWithCaptionMessage.message);
    if (!inner) break;
    node = inner;
  }
  return node;
}

/** نص الرسالة (لو فيه نص) */
function textOf(message) {
  const m = unwrap(message);
  return (
    m.conversation ||
    (m.extendedTextMessage && m.extendedTextMessage.text) ||
    (m.imageMessage && m.imageMessage.caption) ||
    (m.videoMessage && m.videoMessage.caption) ||
    (m.documentMessage && m.documentMessage.caption) ||
    ''
  );
}

/** الرسالة دي جهة اتصال؟ */
function isContact(message) {
  const m = unwrap(message);
  return !!(m.contactMessage || m.contactsArrayMessage);
}

/** كل الأعضاء اللي اتعمل لهم منشن في الرسالة */
function mentionedOf(message) {
  const m = unwrap(message);
  const info =
    (m.extendedTextMessage && m.extendedTextMessage.contextInfo) ||
    (m.imageMessage && m.imageMessage.contextInfo) ||
    (m.videoMessage && m.videoMessage.contextInfo) ||
    null;
  return (info && Array.isArray(info.mentionedJid) && info.mentionedJid) || [];
}

/** الرسالة دي «مسح رسالة»؟ وبيرجّع مفتاح الرسالة اللي اتمسحت */
function revokeOf(message) {
  const m = unwrap(message);
  const protocol = m.protocolMessage;
  if (!protocol || !protocol.key) return null;
  const type = protocol.type;
  if (type !== undefined && type !== null && Number(type) !== 0) return null;
  return protocol.key;
}

/** بيانات الجروب بكاش دقيقة عشان ما نضربش واتساب مع كل رسالة */
async function groupMeta(sock, jid) {
  const hit = metaCache.get(jid);
  if (hit && Date.now() - hit.at < META_TTL) return hit.meta;
  const meta = await sock.groupMetadata(jid);
  metaCache.set(jid, { meta, at: Date.now() });
  return meta;
}

/** بنحفظ الرسالة عشان لو اتمسحت نرجّعها */
function remember(jid, msg) {
  const list = recent.get(jid) || [];
  list.push({ key: msg.key, message: msg.message, at: Date.now() });
  const now = Date.now();
  const fresh = list.filter((item) => now - item.at < RECENT_TTL).slice(-RECENT_MAX);
  recent.set(jid, fresh);
}

function recall(jid, id) {
  const list = recent.get(jid) || [];
  const found = list.find((item) => item.key && item.key.id === id);
  return found || null;
}

/** مسح رسالة — لازم البوت يبقى أدمن */
async function removeMessage(sock, jid, key) {
  await sock.sendMessage(jid, {
    delete: {
      remoteJid: jid,
      fromMe: !!key.fromMe,
      id: key.id,
      participant: key.participant,
    },
  });
}

/** تحذير واحد في الجروب لما البوت مش أدمن (مش مع كل رسالة) */
async function noticeNotAdmin(sock, jid, label) {
  const last = noticeAt.get(jid) || 0;
  if (Date.now() - last < NOTICE_EVERY) return;
  noticeAt.set(jid, Date.now());
  try {
    await sock.sendMessage(jid, { text: `محتاج أكون أدمن عشان ${label}.` });
  } catch (err) {
    console.log(`  (مش قادر أبعت تحذير الأدمن: ${err.message})`);
  }
}

/** بنرجّع الرسالة الممسوحة لصاحبها */
async function repost(sock, jid, original, revokerJid) {
  const text = textOf(original.message).trim();
  const mention = revokerJid ? [bareJid(revokerJid)] : undefined;
  const who = revokerJid ? `@${userOf(revokerJid)}` : 'حد';
  try {
    if (text) {
      await sock.sendMessage(jid, { text: `🗑️ ${who} مسح رسالة:\n\n${text}`, mentions: mention });
      return;
    }
    // ميديا: بنعيد نفس المحتوى زي ما هو
    await sock.sendMessage(jid, { forward: { key: original.key, message: original.message } });
    if (who) await sock.sendMessage(jid, { text: `(الرسالة اللي فوق مسحها ${who})`, mentions: mention });
  } catch (err) {
    console.log(`  (مش قادر أرجّع رسالة ممسوحة: ${err.message})`);
    try {
      await sock.sendMessage(jid, { text: `🗑️ ${who} مسح رسالة (مش قادر أرجّعها).`, mentions: mention });
    } catch (inner) {
      console.log(`  (ومش قادر أبعت بدالها كمان: ${inner.message})`);
    }
  }
}

/**
 * البوابة: بتتنادى مرة واحدة لكل رسالة جروب.
 * بترجّع { skip: true } لو الرسالة اتعالجت هنا ومش المفروض تكمل للأوامر.
 */
async function intercept({ sock, msg, fromSelf }) {
  const jid = (msg && msg.key && msg.key.remoteJid) || '';
  if (!jid.endsWith('@g.us')) return { skip: false };

  const s = settings.get(jid);
  const anyGuard =
    s.antilink || s.antidelete || s.anticontact || s.filter || s.mute || s.antitag || s.tagnotadmin || s.antibot || (s.banned && s.banned.length);
  if (!anyGuard) return { skip: false };

  const senderJid = bareJid((msg.key && (msg.key.participant || msg.key.participantAlt)) || '');

  // صاحب الرقم: أوامره بتشتغل عادي مهما كانت الإعدادات
  if (fromSelf) {
    if (s.antidelete) remember(jid, msg);
    return { skip: false };
  }

  // الرسالة اللي حد مسحها بتيجي من صاحبها — لازم نشوفها قبل أي حاجة
  const revoked = revokeOf(msg.message);
  if (s.antidelete && revoked) {
    const original = recall(jid, revoked.id);
    if (original) {
      await repost(sock, jid, original, senderJid);
      return { skip: true };
    }
    return { skip: false };
  }

  // بنحفظ المحتوى قبل ما نمسحه
  if (s.antidelete) remember(jid, msg);

  let participants = [];
  let botIsAdmin = false;
  try {
    const meta = await groupMeta(sock, jid);
    participants = (meta && meta.participants) || [];
    botIsAdmin = isAdmin(participants, botJid(sock));
  } catch (err) {
    console.log(`  (مش قادر أجيب أعضاء الجروب: ${err.message})`);
  }
  const senderIsAdmin = isAdmin(participants, senderJid);

  // الأدمن مستثنى من المنع (إلا الطرد والتحذير مش بيتأثرو)
  const exempt = senderIsAdmin;

  // الأعضاء المحظورين: أي رسالة منهم بتتشال
  const senderNumber = userOf(senderJid);
  if (s.banned && s.banned.includes(senderNumber)) {
    if (botIsAdmin) {
      try {
        await removeMessage(sock, jid, msg.key);
      } catch (err) {
        console.log(`  (مش قادر أمسح رسالة محظور: ${err.message})`);
      }
    }
    return { skip: true };
  }

  // المنشن الجماعي
  const mentions = mentionedOf(msg.message);
  if (s.antitag && !exempt && mentions.length >= 5) {
    if (botIsAdmin) {
      try {
        await removeMessage(sock, jid, msg.key);
      } catch (err) {
        console.log(`  (مش قادر أمسح منشن جماعي: ${err.message})`);
      }
    } else {
      await noticeNotAdmin(sock, jid, 'أمسح المنشن الجماعي');
    }
    return { skip: true };
  }
  // ممنوع أي منشن من غير الأدمن
  if (s.tagnotadmin && !exempt && mentions.length >= 1) {
    if (botIsAdmin) {
      try {
        await removeMessage(sock, jid, msg.key);
      } catch (err) {
        console.log(`  (مش قادر أمسح المنشن: ${err.message})`);
      }
    } else {
      await noticeNotAdmin(sock, jid, 'أمسح المنشن');
    }
    return { skip: true };
  }

  // بوتات: واتساب مش بيقول للحساب إن المرسل بوت، فبنمسح أي مرسل مش عضو في الجروب
  // (بوت بيبعت بعد ما اتشال، أو من لينك دعوة). البوت المعروف بيتقفل بـ .ban
  const senderIsMember = participants.some((p) => bareJid(p.id) === senderJid);
  if (s.antibot && !exempt && !senderIsMember) {
    if (botIsAdmin) {
      try {
        await removeMessage(sock, jid, msg.key);
      } catch (err) {
        console.log(`  (مش قادر أمسح رسالة بوت: ${err.message})`);
      }
    }
    return { skip: true };
  }

  // جهات الاتصال
  if (s.anticontact && !exempt && isContact(msg.message)) {
    if (botIsAdmin) {
      try {
        await removeMessage(sock, jid, msg.key);
      } catch (err) {
        console.log(`  (مش قادر أمسح جهة الاتصال: ${err.message})`);
        await noticeNotAdmin(sock, jid, 'أمسح جهات الاتصال');
      }
    } else {
      await noticeNotAdmin(sock, jid, 'أمسح جهات الاتصال');
    }
    return { skip: true };
  }

  // اللينكات
  const text = textOf(msg.message);
  if (s.antilink && !exempt && LINK_RE.test(text)) {
    if (botIsAdmin) {
      try {
        await removeMessage(sock, jid, msg.key);
      } catch (err) {
        console.log(`  (مش قادر أمسح اللينك: ${err.message})`);
        await noticeNotAdmin(sock, jid, 'أمسح اللينكات');
      }
    } else {
      await noticeNotAdmin(sock, jid, 'أمسح اللينكات');
    }
    return { skip: true };
  }

  // الكلمات الممنوعة
  if (s.filter && !exempt && s.words.length && text) {
    const lower = text.toLowerCase();
    const hit = s.words.find((word) => word && lower.includes(word));
    if (hit) {
      if (botIsAdmin) {
        try {
          await removeMessage(sock, jid, msg.key);
        } catch (err) {
          console.log(`  (مش قادر أمسح الكلمة الممنوعة: ${err.message})`);
        }
      } else {
        await noticeNotAdmin(sock, jid, 'أمسح الكلمات الممنوعة');
      }
      // التحذير بيشتغل بس لو نظام التحذيرات مفتوح
      if (s.warn) {
        await applyWarn({ sock, jid, senderJid, settingsNow: s, botIsAdmin, reason: `كلمة ممنوعة: ${hit}` });
      }
      return { skip: true };
    }
  }

  // كتم البوت
  if (s.mute) return { skip: true };

  return { skip: false };
}

/**
 * تحذير + طرد لو وصل للحد.
 * التحذير بيشتغل لوحده حتى من غير فلتر، عشان أمر .warn يقدر يستخدمه.
 */
async function applyWarn({ sock, jid, senderJid, settingsNow, botIsAdmin, reason }) {
  if (!senderJid) return null;
  const count = settings.addWarn(jid, userOf(senderJid));
  const limit = Number(settingsNow.warnLimit) || 3;
  const who = `@${userOf(senderJid)}`;
  if (count >= limit) {
    if (botIsAdmin) {
      try {
        await sock.sendMessage(jid, { text: `${who} وصل ${count} تحذيرات — باي 👋`, mentions: [senderJid] });
        await sock.groupParticipantsUpdate(jid, [senderJid], 'remove');
        settings.resetWarn(jid, userOf(senderJid));
        return count;
      } catch (err) {
        console.log(`  (مش قادر أطرده: ${err.message})`);
      }
    }
    await sock.sendMessage(jid, {
      text: `${who} وصل ${count} تحذيرات${reason ? ` (${reason})` : ''} — لازم أكون أدمن عشان أطرده.`,
      mentions: [senderJid],
    });
    return count;
  }
  await sock.sendMessage(jid, {
    text: `${who} خد تحذير ${count}/${limit}${reason ? ` — ${reason}` : ''}`,
    mentions: [senderJid],
  });
  return count;
}

/** بيمسح الرسايل المحفوظة لجروب واحد (أمر .clear) */
function clearRecent(jid) {
  const had = (recent.get(jid) || []).length;
  recent.delete(jid);
  return had;
}

/** للاختبارات */
function _reset() {
  recent.clear();
  metaCache.clear();
  noticeAt.clear();
}

module.exports = { intercept, applyWarn, textOf, isContact, revokeOf, unwrap, mentionedOf, clearRecent, _reset };
