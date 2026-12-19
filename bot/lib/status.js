'use strict';

/**
 * أوتوماتيك الحالات (ستوري واتساب).
 *
 * الميزة اختيارية ومقفولة من الأول، وصاحب الرقم بس هو اللي بيشغّلها.
 * الإعداد بيتحفظ في data/autostatus.json، وميديا الحالات اللي بتتحفظ في data/status/.
 *
 * فيه تهدئة (throttle) بين كل مشاهدة والتانية، وسقف لعدد الملفات وحجم المجلد
 * عشان الديسك ما يتملاش. كل اللي بنستخدمه من مكتبة واتساب نفسها: readMessages
 * للمشاهدة — مفيش أي API خارجي.
 *
 * مفيش رياكشن على الحالات خالص: الميزة دي اتشالت بقرار صاحب البوت، والإعداد
 * بتاعها اتشال من الملف فمينفعش تترجع تتفتح من الأمر.
 */

const fs = require('fs');
const path = require('path');

const { accountJids, bareJid } = require('./group');

/** مجلد data اللي فيه قاعدة البيانات — بيفضل بعد أي رفع جديد للملفات. */
function dataDir() {
  const dbFile = process.env.DB_FILE || path.join(__dirname, '..', '..', 'data', 'haydra.db');
  return path.dirname(path.resolve(dbFile));
}

const STATUS_DIR = process.env.STATUS_DIR || path.join(dataDir(), 'status');
const CONFIG_FILE = path.join(dataDir(), 'autostatus.json');

// سقوف الحفظ: ملف واحد، عدد الملفات، وحجم المجلد كله
const MAX_FILE_BYTES = Number(process.env.STATUS_MAX_FILE_MB || 16) * 1024 * 1024;
const MAX_FILES = Number(process.env.STATUS_MAX_FILES || 200);
const MAX_DIR_BYTES = Number(process.env.STATUS_MAX_DIR_MB || 200) * 1024 * 1024;

// تهدئة: أقرب مسافة بين كل عملية والتانية، وأقصى عدد في الساعة
const VIEW_GAP_MS = Number(process.env.STATUS_VIEW_GAP_MS || 4000);
const VIEW_PER_HOUR = Number(process.env.STATUS_VIEW_PER_HOUR || 240);

// أنواع الميديا اللي بنحفظها (نفس اللي واتساب بيسمح بيه في الحالة)
const KINDS = {
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
};

const DEFAULTS = { enabled: false, saveOn: false };

/** الإعداد الحالي — أي حاجة مش موجودة بترجع للافتراضي المقفول */
function config() {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) || {};
  } catch {
    saved = {};
  }
  return {
    enabled: saved.enabled === true,
    saveOn: saved.saveOn === true,
  };
}

/** بيغيّر الإعداد ويكتبه على الديسك (ملف مؤقت وبعدها rename) */
function update(patch) {
  const next = { ...config(), ...(patch || {}) };
  // reactOn مش بنكتبه: لو كان متحفظ في الملف القديم بيتشال مع أول كتابة
  const clean = {
    enabled: next.enabled === true,
    saveOn: next.saveOn === true,
    at: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  const tmp = `${CONFIG_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(clean, null, 2) + '\n');
  fs.renameSync(tmp, CONFIG_FILE);
  return config();
}

// سجل بسيط لآخر العمليات — في الذاكرة، وبيتصفّر مع كل restart
const log = { view: [] };

/** التهدئة: مسافة كافية بين العمليات وعدد محدود في الساعة */
function allow(bucket, gapMs, perHour) {
  const now = Date.now();
  const times = log[bucket];
  while (times.length && now - times[0] > 60 * 60 * 1000) times.shift();
  if (times.length >= perHour) return false;
  if (times.length && now - times[times.length - 1] < gapMs) return false;
  times.push(now);
  return true;
}

function extFromMime(kind, mimetype) {
  const type = String(mimetype || '').toLowerCase();
  if (type.includes('jpeg')) return 'jpg';
  if (type.includes('png')) return 'png';
  if (type.includes('webp')) return 'webp';
  if (type.includes('mp4')) return 'mp4';
  if (type.includes('ogg')) return 'ogg';
  if (type.includes('mpeg')) return 'mp3';
  if (type.includes('pdf')) return 'pdf';
  return kind === 'image' ? 'jpg' : kind === 'video' ? 'mp4' : 'ogg';
}

/** بيشيل الأقدم لما المجلد يعدّي سقف العدد أو الحجم */
function pruneFolder(folder) {
  let files;
  try {
    files = fs
      .readdirSync(folder)
      .map((name) => {
        const full = path.join(folder, name);
        try {
          const st = fs.statSync(full);
          return st.isFile() ? { full, size: st.size, at: st.mtimeMs } : null;
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => a.at - b.at);
  } catch {
    return;
  }
  let total = files.reduce((sum, f) => sum + f.size, 0);
  files.forEach((file, i) => {
    const tooMany = files.length - i > MAX_FILES;
    if (tooMany || total > MAX_DIR_BYTES) {
      try {
        fs.rmSync(file.full, { force: true });
        total -= file.size;
      } catch {
        /* المرة الجاية */
      }
    }
  });
}

/** بيحفظ ميديا الحالة ويرجّع مسارها */
function saveMedia({ messageId, kind, mimetype, buffer }) {
  fs.mkdirSync(STATUS_DIR, { recursive: true });
  const safeId = String(messageId || 'status').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'status';
  const file = path.join(STATUS_DIR, `${Date.now()}-${safeId}.${extFromMime(kind, mimetype)}`);
  fs.writeFileSync(file, buffer);
  pruneFolder(STATUS_DIR);
  return file;
}

/** نوع الميديا اللي في الحالة، أو null لو نص */
function mediaOf(message) {
  for (const key of Object.keys(KINDS)) {
    if (message && message[key]) return { key, kind: KINDS[key], node: message[key] };
  }
  return null;
}

/** رقم صاحب الرقم (الجلسة) كـ jid عادي — شات «رسالة لنفسك» */
function ownerJid(sock) {
  // المكتبة مش بتحط user على السوكيت — الاعتماد هو المصدر (id = الرقم، lid = LID)
  const forms = accountJids(sock);
  return forms.find((jid) => jid.endsWith('@s.whatsapp.net')) || forms[0] || '';
}

/** الأغلفة اللي ممكن الحالة تيجي جواها */
const WRAPPERS = [
  'ephemeralMessage',
  'viewOnceMessage',
  'viewOnceMessageV2',
  'viewOnceMessageV2Extension',
  'documentWithCaptionMessage',
];

/** الرسالة من غير أي غلاف */
function unwrap(message) {
  let node = message || {};
  for (let i = 0; i < 3; i += 1) {
    let inner = null;
    for (const key of WRAPPERS) {
      if (node[key] && node[key].message) {
        inner = node[key].message;
        break;
      }
    }
    if (!inner) break;
    node = inner;
  }
  return node;
}

/**
 * دي حالة فعلية ولا ستانزا تانية على status@broadcast؟
 *
 * واتساب بيبعت على نفس العنوان حاجات مش حالات: رياكشن على حالة، حالة اتمسحت
 * (protocolMessage)، تصويت، إلخ. قبل كده كلهم كانوا بيتحسبوا «شفت حالة» وبيوصل
 * فيهم تقرير باسم اللي عمل الرياكشن. الحالة بقت بس اللي فيها ميديا أو نص.
 */
function isStatusPost(message) {
  const node = unwrap(message);
  if (!node || typeof node !== 'object') return false;
  if (Object.keys(KINDS).some((key) => node[key])) return true;
  const text = node.conversation || (node.extendedTextMessage && node.extendedTextMessage.text);
  return !!String(text || '').trim();
}

/** اللي نشر الحالة: الرقم لو موجود، وبعده البديل، وبعده الـLID */
function posterJid(msg) {
  const key = (msg && msg.key) || {};
  return String(
    key.participantAlt || key.remoteJidAlt || key.participant || (msg && msg.participant) || ''
  );
}

/** الـLID → رقم حقيقي عن طريق خرايط المكتبة (لو موجودة) */
async function toNumber(sock, jid) {
  const raw = String(jid || '');
  if (!raw) return '';
  if (raw.endsWith('@s.whatsapp.net')) return raw.split('@')[0];
  if (!raw.endsWith('@lid')) return '';
  try {
    const map = sock && sock.signalRepository && sock.signalRepository.lidMapping;
    if (map && typeof map.getPNForLID === 'function') {
      const pn = await map.getPNForLID(raw);
      const clean = bareJid(pn);
      if (clean && clean.endsWith('@s.whatsapp.net')) return clean.split('@')[0];
    }
  } catch {
    /* مش مشكلة: بنكمل */
  }
  return '';
}

/**
 * الاسم اللي بيتعرض لصاحب الرقم: اسم اللي نشر الحالة، وبعده رقمه، وبعده «حد».
 * ممنوع نطبع jid خام — الـLID ١٥ رقم وبيبان كأنه رقم تليفون وهو مش رقم حد.
 */
async function whoOf(sock, msg) {
  const push = String((msg && msg.pushName) || '').trim();
  if (push) return push;
  return (await toNumber(sock, posterJid(msg))) || 'حد';
}

/**
 * الحالة دي من حساب الجلسة نفسه؟
 *
 * المكتبة بتحط fromMe للحالات من الرقم بس (isMe(participant))، فحالة صاحب
 * الرقم لما تيجي بالـLID بتوصل fromMe=false. عشان كده بنقارن كل أشكال
 * الحالة (الرقم والبديل والـLID) بكل أشكال حساب الجلسة من الاعتماد.
 */
function isOwnStatus(sock, msg) {
  if (!msg || !msg.key) return false;
  if (msg.key.fromMe) return true;
  const mine = new Set(accountJids(sock).map((jid) => bareJid(jid)).filter(Boolean));
  if (!mine.size) return false;
  for (const value of [msg.key.participant, msg.key.participantAlt, msg.key.remoteJidAlt]) {
    const jid = bareJid(value);
    if (jid && mine.has(jid)) return true;
  }
  return false;
}

/** «من مين · الساعة كام» — الوقت اللي اتنشرت فيه الحالة */
async function captionOf(sock, msg) {
  const who = await whoOf(sock, msg);
  const ts = Number(msg && msg.messageTimestamp) || Math.floor(Date.now() / 1000);
  const d = new Date(ts * 1000);
  const at = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `من ${who} · ${at}`;
}

/**
 * بيبعت نسخة من ميديا الحالة لصاحب الرقم في شات نفسه.
 * الملف بيفضل محفوظ على الديسك لو الإرسال فشل — بنسجّل وخلاص.
 */
async function sendToOwner({ sock, msg, media, buffer, note }) {
  const log = typeof note === 'function' ? note : () => {};
  if (isOwnStatus(sock, msg)) return false; // حالاته هو — مش محتاج نسخة
  const jid = ownerJid(sock);
  if (!jid || typeof (sock && sock.sendMessage) !== 'function') {
    log('الحالات: مش عارف أبعت نسخة لصاحب الرقم (الرقم مش معروف)');
    return false;
  }
  const caption = await captionOf(sock, msg);
  const mimetype = (media && media.node && media.node.mimetype) || undefined;
  try {
    if (media.kind === 'image') {
      await sock.sendMessage(jid, { image: buffer, caption, mimetype });
    } else if (media.kind === 'video') {
      await sock.sendMessage(jid, { video: buffer, caption, mimetype });
    } else {
      // الصوت في واتساب مابيعرضش كابشن، فبنبعته وبعده سطر مين نشرها وامتى
      await sock.sendMessage(jid, { audio: buffer, mimetype, ptt: false });
      try {
        await sock.sendMessage(jid, { text: caption });
      } catch (err) {
        log(`الحالات: الصوت اتبعت بس السطر اللي معاه فشل (${err.message})`);
      }
    }
    return true;
  } catch (err) {
    log(`الحالات: الملف اتحفظ بس مش قادر أبعته لصاحب الرقم (${err.message})`);
    return false;
  }
}

/**
 * تقرير لصاحب الرقم في شات نفسه بعد ما الحالة تتشوف فعلاً.
 * بالاسم بس — مفيش أي رقم أو معرّف في الرسالة.
 */
async function reportToOwner({ sock, msg, note }) {
  const log = typeof note === 'function' ? note : () => {};
  if (isOwnStatus(sock, msg)) return false; // حالاته هو — مش محتاج تقرير
  const jid = ownerJid(sock);
  if (!jid || typeof (sock && sock.sendMessage) !== 'function') return false;
  const name = await whoOf(sock, msg);
  const text = ['👀 شفت حالة', `من: ${name}`].join('\n');
  try {
    await sock.sendMessage(jid, { text });
    return true;
  } catch (err) {
    log(`الحالات: مش قادر أبعت تقرير الحالة لصاحب الرقم (${err.message})`);
    return false;
  }
}

/**
 * بيتنادى لكل حالة جديدة.
 * { sock, msg, download } — download هي downloadMediaMessage بتاعة المكتبة (اختيارية).
 * كل فشل بيتسجل وخلاص: الحالة مش أهم من إن البوت يفضل شغال.
 */
async function handle({ sock, msg, download, onLog }) {
  const note = typeof onLog === 'function' ? onLog : () => {};
  const cfg = config();
  if (!sock || !msg || !msg.key) return { viewed: false };
  const key = msg.key;

  // تشخيص من غير أي رقم: وصلت حالة أصلاً، ونوع ميدياها إيه
  const incoming = mediaOf(unwrap(msg.message));
  note(`الحالات: وصلت حالة (${incoming ? incoming.kind : 'نص'})`);

  // مش كل حاجة على status@broadcast حالة: رياكشن أو حالة اتمسحت مش حالة
  if (!isStatusPost(msg.message)) {
    note('الحالات: ستانزا على عنوان الحالات مش حالة (رياكشن/مسح/غيرها) — اتخطّت');
    return { viewed: false };
  }

  if (!cfg.enabled) {
    note('الحالات: المشاهدة مقفولة — الحالة اتخطّت');
    return { viewed: false };
  }

  const out = { viewed: false, saved: '', sentToOwner: false, reported: false };

  // بنشوف الحالة (read receipt) — لو التهدئة مش سامحة نسيبها
  if (!allow('view', VIEW_GAP_MS, VIEW_PER_HOUR)) {
    note('الحالات: التهدئة شغالة، الحالة دي اتخطّت');
    return out;
  }
  try {
    if (typeof sock.readMessages === 'function') await sock.readMessages([key]);
    out.viewed = true;
  } catch (err) {
    note(`الحالات: مش قادر أشوف الحالة (${err.message})`);
    return out;
  }

  // حفظ الميديا
  if (cfg.saveOn) {
    const media = mediaOf(unwrap(msg.message));
    if (media && typeof download === 'function') {
      const declared = Number(media.node.fileLength || 0);
      if (declared && declared > MAX_FILE_BYTES) {
        note('الحالات: الميديا أكبر من الحد، مش هتتحفظ');
      } else {
        try {
          const buffer = await download(msg, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage });
          if (buffer && buffer.length && buffer.length <= MAX_FILE_BYTES) {
            out.saved = saveMedia({
              messageId: key.id,
              kind: media.kind,
              mimetype: media.node.mimetype,
              buffer,
            });
            // وكمان نسخة لصاحب الرقم في شات نفسه — لو فشلت الملف بيفضل محفوظ
            out.sentToOwner = await sendToOwner({ sock, msg, media, buffer, note });
          } else if (buffer && buffer.length) {
            note('الحالات: الميديا أكبر من الحد بعد التنزيل، مش هتتحفظ');
          }
        } catch (err) {
          note(`الحالات: التنزيل فشل (${err.message})`);
        }
      }
    }
  }

  // تقرير في شات صاحب الرقم: الحالة اتشافت فعلاً
  out.reported = await reportToOwner({ sock, msg, note });

  return out;
}

/** بيتصفّر سجل التهدئة — للاختبارات */
function resetThrottle() {
  log.view = [];
}

module.exports = {
  STATUS_DIR,
  CONFIG_FILE,
  MAX_FILE_BYTES,
  MAX_FILES,
  MAX_DIR_BYTES,
  VIEW_GAP_MS,
  VIEW_PER_HOUR,
  KINDS,
  DEFAULTS,
  config,
  update,
  handle,
  saveMedia,
  sendToOwner,
  reportToOwner,
  captionOf,
  whoOf,
  posterJid,
  isStatusPost,
  isOwnStatus,
  ownerJid,
  pruneFolder,
  mediaOf,
  resetThrottle,
};
