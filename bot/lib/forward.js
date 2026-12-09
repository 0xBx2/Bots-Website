'use strict';

/**
 * سياق «مُعاد توجيهه من القناة» على ردود البوت.
 *
 * واتساب بيسمح لأي رسالة تطلع ومعاها contextInfo فيه معلومات قناة، فالرد
 * بيتعرض كأنه جاي من القناة (باسمها الحقيقي) بدل ما يبقى رد عادي.
 *
 * - القنوات في الماب اللي تحت: ضيف أو شيل من هنا وبس.
 * - لو كتبت اسم القناة بإيدك في `name`، هو اللي بيطلع ومش بنقرا ميتاداتا خالص.
 * - الاسم اللي جاي من واتساب شكله متداخل: thread_metadata.name.text،
 *   ولو المكتبة مش لاقياه بترجّع 'Unknown' — وده بنرفضه ومش بنعرضه أبدًا.
 * - البوت بيجرّب القنوات بالترتيب ويستخدم أول واحدة اسمها اتقرأ صح.
 * - لو ولا واحدة اتقرأت: بيكمل بأول واحدة في القائمة والاسم Haydra،
 *   وبيعيد المحاولة كل ٥ دقايق.
 * - CHANNEL_FORWARD=0 بيقفل الحكاية كلها، و CHANNEL_JID بيجبر قناة واحدة بس.
 */

// ═══ القنوات ═══
// ضيف أو شيل هنا. الترتيب مهم: أول واحدة اسمها اتقرأ هي اللي بتتستخدم.
// لو عايز تحدد الاسم بنفسك: اكتبه بين علامتين التنصيص في name وكفاية.
const CHANNELS = [
  { jid: '120363431621628285@newsletter', name: '' },
  { jid: '120363432885159395@newsletter', name: '' },
  { jid: '120363413103088558@newsletter', name: '' },
];

const FALLBACK_NAME = 'Haydra';
const NAME_TTL = 6 * 60 * 60 * 1000; // الاسم الصح بيتخزن ٦ ساعات
const RETRY_TTL = 5 * 60 * 1000; // لو مفيش قناة اتقرأت، بنحاول تاني بعد ٥ دقايق

// أسماء مالهاش لازمة — المكتبة بتحطها لما ما تلاقيش الاسم الحقيقي
const BAD_NAMES = new Set(['unknown', 'undefined', 'null', 'n/a', 'none']);

/** بيقبل الرقم لوحده، أو الـ jid كامل، أو لينك القناة، ويرجّع jid نضيف */
function normalize(jid) {
  const raw = String(jid || '')
    .trim()
    .replace(/^https?:\/\/[^/]+\/channel\//i, '')
    .replace(/\/+$/, '');
  if (!raw) return '';
  return raw.endsWith('@newsletter') ? raw : `${raw}@newsletter`;
}

/** اسم نضيف أو فاضي — بيرفض الفاضي و«Unknown» وأخواتها */
function cleanName(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '';
  if (BAD_NAMES.has(text.toLowerCase())) return '';
  return text;
}

/**
 * اسم القناة من شكل ميتاداتا واتساب على مكتبته:
 *   { thread_metadata: { name: { text: 'اسم القناة' } } }
 * وبندوّر كمان على الأشكال القديمة (name.value / name مباشرة) للأمان.
 */
function nameFromMeta(meta) {
  if (!meta || typeof meta !== 'object') return '';
  const thread = meta.thread_metadata && typeof meta.thread_metadata === 'object' ? meta.thread_metadata : {};
  const candidates = [
    meta.name,
    meta.name && meta.name.text,
    meta.name && meta.name.value,
    thread.name,
    thread.name && thread.name.text,
    thread.name && thread.name.value,
    meta.subject,
  ];
  for (const candidate of candidates) {
    const name = cleanName(candidate);
    if (name) return name;
  }
  return '';
}

/** القنوات اللي هنشتغل عليها — من الماب، أو قناة واحدة لو CHANNEL_JID متحدد */
function channels() {
  const override = String(process.env.CHANNEL_JID || '').trim();
  const list = override ? [{ jid: override, name: '' }] : CHANNELS;
  return list
    .map((entry) => ({ jid: normalize(entry && entry.jid), name: cleanName(entry && entry.name) }))
    .filter((entry) => entry.jid);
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

/** اسم قناة واحدة من ميتاداتا واتساب — '' لو مش مقروء أو جاي Unknown */
async function readName(sock, jid) {
  if (!sock || typeof sock.newsletterMetadata !== 'function') return '';
  try {
    return nameFromMeta(await sock.newsletterMetadata('jid', jid));
  } catch {
    return '';
  }
}

/** بيجرّب القنوات بالترتيب ويرجّع أول واحدة اسمها معروف */
async function resolve(sock) {
  const list = channels();
  for (const entry of list) {
    // اسم مكتوب بإيد صاحبه بيكسب على أي حاجة
    if (entry.name) return { jid: entry.jid, name: entry.name, ok: true, manual: true };
    const name = await readName(sock, entry.jid);
    if (name) return { jid: entry.jid, name, ok: true };
  }
  return { jid: list[0] ? list[0].jid : '', name: FALLBACK_NAME, ok: false };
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
      if (result.ok) {
        console.log(`  ✓ قناة الردود: ${result.name} (${result.jid})${result.manual ? ' — اسم مكتوب بإيدك' : ''}`);
      } else {
        console.warn('  ⚠ مفيش اسم قناة اتقرأ — هستخدم Haydra، وفي محاولة تانية بعد ٥ دقايق');
      }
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
    jid: (active && active.jid) || list[0].jid,
    // حتى لو الكاش فيه حاجة غريبة، اللي بيطلع للعميل لازم يبقى اسم محترم
    name: cleanName(active && active.name) || FALLBACK_NAME,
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

/**
 * سياق الميديا: الردود النصية بتاخد سياق القناة من `reply` في index.js،
 * لكن الفيديو والاستيكر والصورة بيتبعتوا بـ sendMessage على طول — من غير
 * الدالة دي بيطلعوا من غير شارة «معاد توجيهه من القناة».
 * بيرجّع نفس الـ content لو مش ميديا أو لو فيه سياق بالفعل.
 */
function mediaContext(content, sock) {
  if (!content || typeof content !== 'object') return content;
  const isMedia = ['video', 'image', 'sticker', 'audio', 'document'].some((key) => content[key]);
  if (!isMedia || content.contextInfo) return content;
  const contextInfo = contextFor(sock);
  return contextInfo ? { ...content, contextInfo } : content;
}

module.exports = { enabled, channels, contextFor, mediaContext, warmUp, current, normalize, cleanName, nameFromMeta, CHANNELS };
