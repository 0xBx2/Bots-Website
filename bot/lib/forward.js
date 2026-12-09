'use strict';

/**
 * سياق «مُعاد توجيهه من القناة» على ردود البوت.
 *
 * واتساب بيسمح لأي رسالة تطلع ومعاها contextInfo فيه معلومات قناة، فالرد
 * بيتعرض كأنه جاي من القناة (باسمها الحقيقي) بدل ما يبقى رد عادي.
 *
 * - القنوات في الماب اللي تحت: ضيف أو شيل jid من هنا وبس.
 * - البوت بيجرّبهم بالترتيب ويستخدم أول واحدة اتقرأت ميتاداتاها صح.
 * - الاسم بيتقرا مرة كل ٦ ساعات في الخلفية، فالردود مش بتستنى نت.
 * - لو ولا قناة اتقرأت: بيكمل بأول واحدة في القائمة والاسم Haydra (الختم شغال،
 *   بس بالاسم الافتراضي)، وبيعيد المحاولة كل ٥ دقايق.
 * - CHANNEL_FORWARD=0 بيقفل الحكاية كلها، و CHANNEL_JID بيجبر قناة واحدة بس.
 */

// ═══ القنوات ═══
// ضيف أو شيل هنا. الترتيب مهم: أول واحدة بتتقرأ صح هي اللي بتتستخدم.
const CHANNELS = [
  '120363431621628285@newsletter',
  '120363432885159395@newsletter',
  '120363413103088558@newsletter',
];

const FALLBACK_NAME = 'Haydra';
const NAME_TTL = 6 * 60 * 60 * 1000; // الاسم الصح بيتخزن ٦ ساعات
const RETRY_TTL = 5 * 60 * 1000; // لو مفيش قناة اتقرأت، بنحاول تاني بعد ٥ دقايق

/** بيقبل الرقم لوحده، أو الـ jid كامل، أو لينك القناة، ويرجّع jid نضيف */
function normalize(jid) {
  const raw = String(jid || '')
    .trim()
    .replace(/^https?:\/\/[^/]+\/channel\//i, '')
    .replace(/\/+$/, '');
  if (!raw) return '';
  return raw.endsWith('@newsletter') ? raw : `${raw}@newsletter`;
}

/** القنوات اللي هنشتغل عليها — من الماب، أو قناة واحدة لو CHANNEL_JID متحدد */
function channels() {
  const override = String(process.env.CHANNEL_JID || '').trim();
  return (override ? [override] : CHANNELS).map(normalize).filter(Boolean);
}

/** الخيار مفتوح؟ (افتراضي: مفتوح — CHANNEL_FORWARD=0 يقفله) */
function enabled() {
  const value = String(process.env.CHANNEL_FORWARD == null ? '1' : process.env.CHANNEL_FORWARD)
    .trim()
    .toLowerCase();
  return !['0', 'off', 'false', 'no'].includes(value);
}

// القناة الشغالة دلوقتي: { jid, name, ok, at }
let active = null;
// القراءة اللي شغالة دلوقتي — أي حد يطلب الاسم بيلحق بيها بدل ما يفتح واحدة تانية
let pending = null;

/** اسم قناة واحدة من ميتاداتا واتساب — null لو مش مقروء */
async function readName(sock, jid) {
  if (!sock || typeof sock.newsletterMetadata !== 'function') return null;
  try {
    const meta = await sock.newsletterMetadata('jid', jid);
    const fromThread = meta && meta.thread_metadata && meta.thread_metadata.name;
    const name =
      (meta && typeof meta.name === 'string' && meta.name.trim()) ||
      (fromThread && typeof fromThread.value === 'string' && fromThread.value.trim()) ||
      '';
    return name || null;
  } catch {
    return null;
  }
}

/** بيجرّب القنوات بالترتيب ويرجّع أول واحدة اتقرأت */
async function resolve(sock) {
  const list = channels();
  for (const jid of list) {
    const name = await readName(sock, jid);
    if (name) return { jid, name, ok: true };
  }
  return { jid: list[0] || '', name: FALLBACK_NAME, ok: false };
}

/** بيقرا القناة (مرة واحدة في نفس الوقت) ويرجّع الاسم اللي في الكاش */
function warmUp(sock) {
  if (!enabled()) return Promise.resolve(null);
  if (!channels().length) return Promise.resolve(null);
  if (active && Date.now() - active.at < (active.ok ? NAME_TTL : RETRY_TTL)) return Promise.resolve(active.name);
  if (pending) return pending;

  pending = resolve(sock)
    .then((result) => {
      active = { ...result, at: Date.now() };
      if (result.ok) console.log(`  ✓ قناة الردود: ${result.name} (${result.jid})`);
      else console.warn('  ⚠ مفيش قناة اتقرأت — هستخدم الاسم Haydra لحد ما واحدة تتقرأ');
      return result.name;
    })
    .catch(() => (active && active.name) || FALLBACK_NAME)
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** القناة الحالية — ولو الكاش قديم بنجدد في الخلفية من غير ما نستنى */
function current(sock) {
  const list = channels();
  if (!list.length) return null;
  if (!active || Date.now() - active.at >= (active.ok ? NAME_TTL : RETRY_TTL)) warmUp(sock).catch(() => {});
  return {
    jid: (active && active.jid) || list[0],
    name: (active && active.name) || FALLBACK_NAME,
  };
}

/**
 * سياق الرسالة: بيتحط مع أي رد. بيرجع null لو الخيار مقفول أو مفيش قنوات.
 * الشكل اللي واتساب بيقراه: forwardingScore + isForwarded + معلومات القناة.
 */
function contextFor(sock) {
  if (!enabled()) return null;
  const channel = current(sock);
  if (!channel) return null;
  return {
    forwardingScore: 1,
    isForwarded: true,
    forwardedNewsletterMessageInfo: {
      newsletterJid: channel.jid,
      newsletterName: channel.name,
      serverMessageId: 0,
    },
  };
}

module.exports = { enabled, channels, contextFor, warmUp, current, normalize };
