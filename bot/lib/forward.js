'use strict';

const fs = require('fs');
const path = require('path');
const config = require('../config');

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
 * - أي بوست قناة بيوصل ومعاه اسم القناة في الـ context info، الاسم ده بيتخزن
 *   بالـ jid ويبقى هو المصدر الأول — والقراءة من السيرفر تبقى احتياطي.
 * - لو ولا واحدة اتقرأت: بيكمل بأول واحدة في القائمة والاسم Haydra،
 *   وبيعيد المحاولة كل ٥ دقايق (من غير تحذير لو الاسم اتعلم قبل كده).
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

const FALLBACK_NAME = config.brand.latin;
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

// ═══ أسماء اتعلمناها من رسايل حقيقية ═══
// البوست اللي جاي من قناة بيشيل اسم القناة جوه contextInfo.forwardedNewsletterMessageInfo،
// فالاسم ده أدق من أي سؤال للسيرفر: بنخزنه بالـ jid ونستخدمه الأول.
const LEARNED_FILE = path.join(__dirname, '..', '..', 'data', 'forward-names.json');
const LEARNED_MAX = 50;

/** بيقرا الأسماء المحفوظة من الديسك (مرة واحدة عند التحميل) */
function loadLearned() {
  const map = new Map();
  try {
    const data = JSON.parse(fs.readFileSync(LEARNED_FILE, 'utf8'));
    for (const [jid, name] of Object.entries(data || {})) {
      const cleanJid = normalize(jid);
      const cleanValue = cleanName(name);
      if (cleanJid && cleanValue) map.set(cleanJid, cleanValue);
    }
  } catch {
    /* أول تشغيل: مفيش حاجة محفوظة */
  }
  return map;
}

const learned = loadLearned();

/** بيحفظ الخريطة على الديسك — أي مشكلة في الكتابة مش بتوقف الردود */
function saveLearned() {
  try {
    fs.mkdirSync(path.dirname(LEARNED_FILE), { recursive: true });
    fs.writeFileSync(LEARNED_FILE, JSON.stringify(Object.fromEntries(learned)));
  } catch {
    /* الاسم هيفضل في الذاكرة لحد إعادة التشغيل */
  }
}

/** الاسم اللي اتعلمناه لقناة، أو '' لو لسه معندناش */
function learnedName(jid) {
  return learned.get(normalize(jid)) || '';
}

/** فيه اسم اتعلمناه لأي قناة من قنواتنا؟ */
function hasLearnedChannel() {
  return channels().some((entry) => !!learnedName(entry.jid));
}

/** بيتعلم اسم قناة من رسالة حقيقية — بيرجّع true لو الاسم اتخزن */
function learnName(jid, name) {
  const cleanJid = normalize(jid);
  const cleanValue = cleanName(name);
  if (!cleanJid || !cleanValue) return false;
  if (learned.get(cleanJid) === cleanValue) return false;
  learned.set(cleanJid, cleanValue);
  // بنسيب آخر ٥٠ قناة بس
  while (learned.size > LEARNED_MAX) learned.delete(learned.keys().next().value);
  saveLearned();
  return true;
}

/** بيدوّر على forwardedNewsletterMessageInfo جوه محتوى الرسالة */
function newsletterInfoOf(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 3) return null;
  const ctx = node.contextInfo;
  if (ctx && ctx.forwardedNewsletterMessageInfo) return ctx.forwardedNewsletterMessageInfo;
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object' && !Buffer.isBuffer(value)) {
      const found = newsletterInfoOf(value, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

/**
 * بيتعلم من أي رسالة داخلة. رسايل البوت نفسه بتتخطى لأنها مش مصدر حقيقي
 * (ممكن تكون شايلة الاسم الاحتياطي اللي إحنا حاطينه).
 */
function learnFromMessage(msg) {
  if (!msg || !msg.message) return false;
  if (msg.key && msg.key.fromMe) return false;
  const info = newsletterInfoOf(msg.message);
  if (!info) return false;
  const jid = info.newsletterJid || (msg.key && msg.key.remoteJid) || '';
  return learnName(jid, info.newsletterName);
}

// كل سوكيت بنسمع عليه مرة واحدة بس
const listening = new WeakSet();

/** بيركّب مستمع الرسايل على السوكيت — بيتنادى من warmUp وقت الاتصال */
function listen(sock) {
  if (!sock || !sock.ev || typeof sock.ev.on !== 'function') return;
  if (listening.has(sock)) return;
  listening.add(sock);
  try {
    sock.ev.on('messages.upsert', ({ messages } = {}) => {
      for (const msg of messages || []) {
        try {
          learnFromMessage(msg);
        } catch {
          /* رسالة شكلها غريب ما توقعش أي حاجة */
        }
      }
    });
  } catch {
    /* السوكيت مش بيدعم المستمعين */
  }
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
    // وبعده الاسم اللي اتعلمناه من رسالة حقيقية — أدق من أي قراءة
    const known = learnedName(entry.jid);
    if (known) return { jid: entry.jid, name: known, ok: true, learned: true };
    const name = await readName(sock, entry.jid);
    if (name) return { jid: entry.jid, name, ok: true };
  }
  return { jid: list[0] ? list[0].jid : '', name: FALLBACK_NAME, ok: false };
}

/** بيقرا القناة (مرة واحدة في نفس الوقت) ويرجّع الاسم اللي في الكاش */
function warmUp(sock) {
  if (!enabled()) return Promise.resolve(null);
  if (!channels().length) return Promise.resolve(null);
  listen(sock);
  if (active && Date.now() - active.at < (active.ok ? NAME_TTL : RETRY_TTL)) return Promise.resolve(active.name);
  if (pending) return pending;

  pending = resolve(sock)
    .then((result) => {
      active = { ...result, at: Date.now() };
      if (result.ok) {
        const how = result.manual ? ' — اسم مكتوب بإيدك' : result.learned ? ' — الاسم اتعلمناه من رسالة قناة' : '';
        console.log(`  ✓ قناة الردود: ${result.name} (${result.jid})${how}`);
      } else if (!hasLearnedChannel()) {
        // لو عندنا اسم متعلم أصلًا، مفيش داعي نزعّل حد بالتحذير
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
  const jid = (active && active.jid) || list[0].jid;
  return {
    jid,
    // الاسم المتعلم من رسالة حقيقية الأول، وبعده الكاش، وبعده الاحتياطي
    name: learnedName(jid) || cleanName(active && active.name) || FALLBACK_NAME,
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

module.exports = {
  enabled,
  channels,
  contextFor,
  mediaContext,
  warmUp,
  current,
  normalize,
  cleanName,
  nameFromMeta,
  learnFromMessage,
  learnName,
  learnedName,
  listen,
  CHANNELS,
};
