'use strict';

/**
 * حفظ رسايل «مشاهدة مرة واحدة» (view once).
 *
 * كل رقم بيقرر لوحده: الإعداد بيتحفظ في sessions/<id>/viewonce.json والافتراضي
 * مفتوح. الملفات بتتحفظ في data/viewonce/<id>/ واسمها بيبدأ برقم اللي بعت
 * (201012345678_1733800000000.jpg)، وبيتمسح الأقدم لما المجلد يكبر عن الحد
 * عشان ما يتراكمش على السيرفر. الملفات دي مش بتتمسح لما الحساب يتفصل.
 */

const fs = require('fs');
const path = require('path');

const VIEWONCE_DIR = process.env.VIEWONCE_DIR || path.join(__dirname, '..', 'data', 'viewonce');
// أقصى حجم لملف واحد نحاول نحفظه (واتساب نفسه بيسمح بأكبر من كده في الفيديو)
const MAX_BYTES = Number(process.env.VIEWONCE_MAX_MB || 16) * 1024 * 1024;
// سقف المجلد لكل رقم: عدد الملفات والحجم الكلي
const MAX_FILES = Number(process.env.VIEWONCE_MAX_FILES || 100);
const MAX_DIR_BYTES = Number(process.env.VIEWONCE_MAX_DIR_MB || 200) * 1024 * 1024;

const CAPTION = '✅ View Once';

// نوع الميديا اللي بنتعامل معاه، ومفتاح المحتوى اللي واتساب بيسميه بيه
const KINDS = {
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
};

function sessionDir(dir) {
  return dir;
}

/** ملف إعداد الحفظ للجلسة — جوه مجلد الجلسة نفسه. */
function settingsPath(dir) {
  return path.join(sessionDir(dir), 'viewonce.json');
}

/** الحفظ مفتوح ولا مقفول؟ مفيش ملف = مفتوح. */
function isViewOnceOn(dir) {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsPath(dir), 'utf8'));
    return saved.enabled !== false;
  } catch {
    return true;
  }
}

/** يغيّر الإعداد ويكتبه على الديسك (كتابة على ملف مؤقت وبعدها rename). */
function setViewOnce(dir, enabled) {
  const target = settingsPath(dir);
  const tmp = `${target}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify({ enabled: !!enabled, at: new Date().toISOString() }, null, 2) + '\n');
  fs.renameSync(tmp, target);
  return !!enabled;
}

/**
 * بيفك لفّات واتساب (ephemeral، view once، إصداراتها الجديدة) ويرجّع المحتوى
 * الداخلي مع علم إذا كانت الرسالة «مشاهدة مرة واحدة».
 */
function unwrapContent(content) {
  let node = content;
  let viewOnce = false;
  for (let i = 0; i < 5 && node; i += 1) {
    const once = node.viewOnceMessage || node.viewOnceMessageV2 || node.viewOnceMessageV2Extension;
    if (once) {
      viewOnce = true;
      node = once.message;
      continue;
    }
    const wrap = node.ephemeralMessage || node.documentWithCaptionMessage;
    if (wrap) {
      node = wrap.message;
      continue;
    }
    break;
  }
  return { node, viewOnce };
}

/** نوع الميديا (image/video/audio) أو null لو مش من الأنواع دي. */
function contentKind(node, getContentType) {
  if (!node) return null;
  let key = null;
  if (typeof getContentType === 'function') {
    try {
      key = getContentType(node);
    } catch {
      key = null;
    }
  }
  if (!key) key = Object.keys(KINDS).find((k) => node[k]) || null;
  return KINDS[key] || null;
}

/** حجم الملف اللي واتساب بيعلنه قبل التنزيل (0 لو مش معروف). */
function mediaSize(media) {
  const len = media && media.fileLength;
  if (!len) return 0;
  const n =
    typeof len === 'number' ? len : typeof len.toNumber === 'function' ? len.toNumber() : Number(len);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function extFromMime(kind, mimetype) {
  const m = String(mimetype || '').toLowerCase();
  if (kind === 'image') {
    if (m.includes('png')) return 'png';
    if (m.includes('webp')) return 'webp';
    return 'jpg';
  }
  if (kind === 'video') {
    if (m.includes('webm')) return 'webm';
    if (m.includes('quicktime')) return 'mov';
    return 'mp4';
  }
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  return 'ogg';
}

/** بيمسح الأقدم لما المجلد يعدّي سقف العدد أو الحجم. */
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
      .sort((a, b) => b.at - a.at);
  } catch {
    return;
  }
  let total = 0;
  files.forEach((file, i) => {
    total += file.size;
    if (i >= MAX_FILES || total > MAX_DIR_BYTES) {
      try {
        fs.rmSync(file.full, { force: true });
      } catch {
        /* مش مشكلة: هنحاول تاني المرة الجاية */
      }
    }
  });
}

/**
 * رقم من jid عادي (@s.whatsapp.net أو @c.us) بنفس صيغة أرقام الحسابات:
 * أرقام بس من غير + ولا @. أي jid تاني (LID، جروب) بيرجع فاضي.
 */
function phoneFromJid(jid) {
  const raw = String(jid || '');
  const at = raw.indexOf('@');
  if (at === -1) return '';
  const server = raw.slice(at + 1).toLowerCase();
  if (server !== 's.whatsapp.net' && server !== 'c.us') return '';
  const digits = raw.slice(0, at).split(':')[0].replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15 ? digits : '';
}

/** بيحفظ الميديا في مجلد الرقم ويرجّع مسارها. */
function saveMedia({ sessionId, phone, messageId, kind, mimetype, buffer }) {
  const folder = path.join(VIEWONCE_DIR, String(sessionId));
  fs.mkdirSync(folder, { recursive: true });
  const ext = extFromMime(kind, mimetype);
  const stamp = Date.now();
  const num = String(phone || '').replace(/\D/g, '');
  let file;
  if (num) {
    // اسم مفهوم: رقم اللي بعت الميديا وبعده الوقت، ولو نفس اللحظة فيها ملفين
    // نزيد رقم صغير في الآخر (-1، -2…) عشان الاسم يفضل فريد.
    let i = 0;
    file = path.join(folder, `${num}_${stamp}.${ext}`);
    while (fs.existsSync(file) && i < 100) {
      i += 1;
      file = path.join(folder, `${num}_${stamp}-${i}.${ext}`);
    }
  } else {
    // مفيش رقم معروف (مرسل LID مثلًا): نرجع للاسم القديم
    const safeId = String(messageId || 'msg').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'msg';
    file = path.join(folder, `${stamp}-${safeId}.${ext}`);
  }
  fs.writeFileSync(file, buffer);
  pruneFolder(folder);
  return file;
}

module.exports = {
  VIEWONCE_DIR,
  MAX_BYTES,
  MAX_FILES,
  CAPTION,
  KINDS,
  isViewOnceOn,
  setViewOnce,
  unwrapContent,
  contentKind,
  mediaSize,
  extFromMime,
  pruneFolder,
  phoneFromJid,
  saveMedia,
};
