'use strict';

/**
 * سياق «مُعاد توجيهه من القناة» على ردود البوت.
 *
 * واتساب بيسمح لأي رسالة تطلع ومعاها contextInfo فيه معلومات قناة، فالرد
 * بيتعرض كأنه جاي من القناة (باسمها الحقيقي) بدل ما يبقى رد عادي.
 *
 * - الاسم بيتقرا من ميتاداتا القناة نفسها، ولو القراءة فشلت بنستخدم Haydra.
 * - القراءة بتحصل في الخلفية مرة كل ٦ ساعات، فالردود مش بتستنى نت.
 * - المفتاح: CHANNEL_FORWARD=0 بيقفل الحكاية كلها من غير ما تلمس كود.
 */

const FALLBACK_NAME = 'Haydra';
const NAME_TTL = 6 * 60 * 60 * 1000; // الاسم الصح بيتخزن ٦ ساعات
const RETRY_TTL = 5 * 60 * 1000; // لو فشلنا، بنحاول تاني بعد ٥ دقايق

/**
 * jid القناة — من .env أو القناة الافتراضية بتاعة صاحب البوت.
 * بيقبل الرقم لوحده، أو الـ jid كامل، أو لينك القناة زي ما هو مكتوب.
 */
function channelJid() {
  const raw = String(process.env.CHANNEL_JID || '0029Vb9pzeUJP20z0qtxvU1a@newsletter')
    .trim()
    .replace(/^https?:\/\/[^/]+\/channel\//i, '')
    .replace(/\/+$/, '');
  return raw.endsWith('@newsletter') ? raw : `${raw}@newsletter`;
}

/** الخيار مفتوح؟ (افتراضي: مفتوح — CHANNEL_FORWARD=0 يقفله) */
function enabled() {
  const value = String(process.env.CHANNEL_FORWARD == null ? '1' : process.env.CHANNEL_FORWARD)
    .trim()
    .toLowerCase();
  return !['0', 'off', 'false', 'no'].includes(value);
}

// الاسم متخزن في الذاكرة: { name, at, ok }
let cache = null;
// القراءة اللي شغالة دلوقتي — أي حد يطلب الاسم بيلحق بيها بدل ما يفتح واحدة تانية
let pending = null;

/** اسم القناة من ميتاداتا واتساب — بيرجع { name, ok } */
async function fetchName(sock) {
  if (!sock || typeof sock.newsletterMetadata !== 'function') return { name: FALLBACK_NAME, ok: false };
  try {
    const meta = await sock.newsletterMetadata('jid', channelJid());
    const fromThread = meta && meta.thread_metadata && meta.thread_metadata.name;
    const name =
      (meta && typeof meta.name === 'string' && meta.name.trim()) ||
      (fromThread && typeof fromThread.value === 'string' && fromThread.value.trim()) ||
      '';
    if (!name) return { name: FALLBACK_NAME, ok: false };
    return { name, ok: true };
  } catch {
    return { name: FALLBACK_NAME, ok: false };
  }
}

/** بيقرا الاسم (مرة واحدة في نفس الوقت) ويرجّع الاسم اللي في الكاش */
function warmUp(sock) {
  if (!enabled()) return Promise.resolve(null);
  if (cache && Date.now() - cache.at < (cache.ok ? NAME_TTL : RETRY_TTL)) {
    return Promise.resolve(cache.name);
  }
  if (pending) return pending;

  pending = fetchName(sock)
    .then((result) => {
      cache = { name: result.name, at: Date.now(), ok: result.ok };
      if (!result.ok) console.warn('  ⚠ مش قادر أقرا اسم قناة الردود — هستخدم Haydra');
      return cache.name;
    })
    .catch(() => (cache && cache.name) || FALLBACK_NAME)
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** الاسم الحالي (من الكاش أو الافتراضي) — وبنجدد في الخلفية لو الكاش قديم */
function nameOf(sock) {
  if (!cache || Date.now() - cache.at >= (cache.ok ? NAME_TTL : RETRY_TTL)) {
    warmUp(sock).catch(() => {});
  }
  return (cache && cache.name) || FALLBACK_NAME;
}

/**
 * سياق الرسالة: بيتحط مع أي رد. بيرجع null لو الخيار مقفول.
 * الشكل اللي واتساب بيقراه: forwardingScore + isForwarded + معلومات القناة.
 */
function contextFor(sock) {
  if (!enabled()) return null;
  return {
    forwardingScore: 1,
    isForwarded: true,
    forwardedNewsletterMessageInfo: {
      newsletterJid: channelJid(),
      newsletterName: nameOf(sock),
      serverMessageId: 0,
    },
  };
}

module.exports = { enabled, channelJid, contextFor, warmUp, nameOf };
