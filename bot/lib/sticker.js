'use strict';

const config = require('../config');

/**
 * تحويل الصور لاستيكرات واتساب والعكس — كله على السيرفر، مفيش أي API خارجي.
 *
 * واتساب بيقبل الاستيكر WebP مقاس ٥١٢×٥١٢. التحويل بيحصل بـ sharp لو مسطبة،
 * واسم الباكدج بيتكتب جوه ملف الـ WebP نفسه (واتساب بيقراه من EXIF).
 */

const { unwrapContent } = require('../../lib/view-once');

const SIDE = 512; // مقاس الاستيكر اللي واتساب بيقبله
const MAX_INPUT = 12 * 1024 * 1024; // أقصى صورة ندخلها
const MAX_STICKER = 900 * 1024; // سقف آمن تحت حد واتساب (١ ميجا)
// أقصى حجم ميديا بننزّلها من رسالة عشان نحولها — حماية للذاكرة
const MAX_DOWNLOAD = Number(process.env.MEDIA_DOWNLOAD_MAX_MB || 64) * 1024 * 1024;

// مكتبة الصور بتتحمّل وقت الحاجة، عشان لو مش مسطبة البوت يفضل شغال
let sharpLib;
function sharp() {
  if (sharpLib === undefined) {
    try {
      sharpLib = require('sharp');
    } catch {
      sharpLib = null;
    }
  }
  return sharpLib;
}

// مكتبة تعديل الاستيكرات (node-webpmux) — بتتحمّل وقت الحاجة برضه
let webpmuxLib;
function webpmux() {
  if (webpmuxLib === undefined) {
    try {
      webpmuxLib = require('node-webpmux');
    } catch {
      webpmuxLib = null;
    }
  }
  return webpmuxLib;
}

/** مكتبة تعديل الاستيكرات موجودة؟ */
function hasWebpmux() {
  return !!webpmux();
}

/** مكتبة الصور موجودة على السيرفر؟ */
function hasSharp() {
  return !!sharp();
}

/** معلومات الرد المقتبس (اللي بنرد عليه) */
function quotedInfo(msg) {
  const message = (msg && msg.message) || {};
  const from = (node) => node && node.contextInfo;
  const info =
    from(message.extendedTextMessage) ||
    from(message.imageMessage) ||
    from(message.videoMessage) ||
    from(message.stickerMessage) ||
    from(message.documentMessage) ||
    null;
  if (!info || !info.quotedMessage) return null;
  // بنفك لفّات «مشاهدة مرة واحدة» عشان نوصل للميديا نفسها
  const { node } = unwrapContent(info.quotedMessage);
  return { info, node };
}

/** نوع الميديا في الرد: صورة أو استيكر أو فيديو */
function mediaOf(quoted) {
  const node = quoted && quoted.node;
  if (!node) return null;
  if (node.imageMessage) return { kind: 'image', media: node.imageMessage };
  if (node.stickerMessage) return { kind: 'sticker', media: node.stickerMessage };
  if (node.videoMessage) return { kind: 'video', media: node.videoMessage };
  if (node.documentMessage) {
    const mime = String(node.documentMessage.mimetype || '');
    if (mime.startsWith('image/')) return { kind: 'image', media: node.documentMessage };
  }
  return null;
}

/** بينزّل الميديا اللي بنرد عليها ويرجّعها buffer */
async function downloadQuoted(sock, msg, quoted) {
  const baileys = await import('haydraxbaileys');
  const download =
    baileys.downloadMediaMessage || (baileys.default && baileys.default.downloadMediaMessage);
  if (typeof download !== 'function') throw new Error('المكتبة المسطبة مفيهاش downloadMediaMessage');

  const logger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, trace: () => {}, child: () => logger };
  const key = {
    remoteJid: msg.key.remoteJid,
    id: quoted.info.stanzaId,
    participant: quoted.info.participant,
    fromMe: false,
  };
  return download({ key, message: quoted.info.quotedMessage }, 'buffer', {}, {
    reuploadRequest: sock.updateMediaMessage,
    logger,
  }).then((buffer) => {
    // ميديا أكبر من السقف مش بنكمل بيها — بدل ما الذاكرة تتقل
    if (buffer && buffer.length > MAX_DOWNLOAD) {
      throw new Error('الميديا أكبر من الحد المسموح');
    }
    return buffer;
  });
}

// قالب EXIF اللي واتساب بيقرا منه اسم الباكدج — نفس القالب المستخدم في مكتبات الاستيكرات
const EXIF_TEMPLATE = Buffer.from([
  0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x16, 0x00, 0x00, 0x00,
]);

/** chunk جوه ملف WebP: اسم + طول + بيانات + حشو لعدد زوجي */
function webpChunk(type, payload) {
  const head = Buffer.alloc(8);
  head.write(type, 0, 'ascii');
  head.writeUInt32LE(payload.length, 4);
  const pad = payload.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0);
  return Buffer.concat([head, payload, pad]);
}

/** ملف VP8X بيوصف أبعاد الصورة وأعلام المميزات (منها EXIF) */
function vp8xChunk(width, height) {
  const payload = Buffer.alloc(10);
  payload[0] = 0x08; // علم EXIF
  payload.writeUIntLE(width - 1, 4, 3);
  payload.writeUIntLE(height - 1, 7, 3);
  return webpChunk('VP8X', payload);
}

/**
 * "الباكدج | المؤلف" → { pack, author }، وأي جزء ناقص بياخد الافتراضي.
 * نفس الشكل اللي .sticker بياخده، عشان أوامر الاستيكر كلها تتكلم بنفس اللغة.
 */
function splitPack(text, { pack = config.sticker.pack, author = config.sticker.author } = {}) {
  const raw = String(text || '').trim();
  if (!raw) return { pack, author };
  const [first, ...rest] = raw.split('|');
  return { pack: (first || '').trim() || pack, author: rest.join('|').trim() || author };
}

/**
 * الاستيكر متحرك فعلاً ولا ساكن؟ بنقرا chunks الملف: ANIM/ANMF معناها فيه فريمات.
 * ليه ده مهم: واتساب بيعتمد على العلم اللي في الرسالة، ولو العلم مش مطابق للملف
 * الموبايل بيقول "Couldn't download sticker".
 */
function webpIsAnimated(webp) {
  if (!webp || webp.length < 12) return false;
  let offset = 12; // بعد RIFF + الطول + WEBP
  while (offset + 8 <= webp.length) {
    const type = webp.toString('ascii', offset, offset + 4);
    const length = webp.readUInt32LE(offset + 4);
    if (type === 'ANIM' || type === 'ANMF') return true;
    offset += 8 + length + (length % 2);
  }
  return false;
}

/**
 * بيكتب اسم الباكدج والمؤلف جوه الاستيكر.
 * بنقرا chunks الملف ونحط EXIF بعد VP8X ونولّع علمه، وبعدها نصلّح طول RIFF.
 */
/** EXIF واتساب: اسم الباكدج والمؤلف — ده اللي واتساب بيقراه ويعرضه */
function packExif(pack, author, extra) {
  const json = Buffer.from(
    JSON.stringify({
      'sticker-pack-id': 'com.haydra.bot',
      'sticker-pack-name': String(pack || config.sticker.pack),
      'sticker-pack-publisher': String(author || config.sticker.author),
      emojis: (extra && extra.emojis) || ['🙂'],
      // استيكرات الصوت: واتساب بيقرا منها بصمة الصوت
      ...(extra || {}),
    }),
    'utf8'
  );
  const exif = Buffer.concat([Buffer.from(EXIF_TEMPLATE), json]);
  // طول بيانات الـ JSON لازم يتكتب في الـ IFD (offset ١٤)، وإلا أي قارئ EXIF
  // بيقرا صفر بايت ومش بيلاقي اسم الباكدج ولا بصمة الصوت
  exif.writeUIntLE(json.length, 14, 4);
  return exif;
}

function withPack(webp, pack, author, extra) {
  const exif = webpChunk('EXIF', packExif(pack, author, extra));

  const chunks = [];
  let hasVp8x = false;
  let offset = 12; // بعد RIFF + الطول + WEBP
  while (offset + 8 <= webp.length) {
    const type = webp.toString('ascii', offset, offset + 4);
    const length = webp.readUInt32LE(offset + 4);
    const end = offset + 8 + length + (length % 2);
    const chunk = Buffer.from(webp.subarray(offset, end));
    if (type === 'VP8X' && chunk.length >= 9) {
      hasVp8x = true;
      chunk[8] = chunk[8] | 0x08; // علم EXIF
      chunks.push(chunk);
      chunks.push(exif);
    } else if (type !== 'EXIF') {
      chunks.push(chunk);
    }
    offset = end;
  }
  if (!hasVp8x) {
    chunks.unshift(vp8xChunk(SIDE, SIDE));
    chunks.splice(1, 0, exif);
  }

  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(12);
  head.write('RIFF', 0, 'ascii');
  head.writeUInt32LE(body.length + 4, 4);
  head.write('WEBP', 8, 'ascii');
  return Buffer.concat([head, body]);
}

/** chunks ملف WebP، أو null لو الملف مقطوع أو مش سليم */
function webpChunks(webp) {
  if (!webp || webp.length < 12) return null;
  const chunks = [];
  let offset = 12; // بعد RIFF + الطول + WEBP
  while (offset + 8 <= webp.length) {
    const type = webp.toString('ascii', offset, offset + 4);
    const length = webp.readUInt32LE(offset + 4);
    const end = offset + 8 + length + (length % 2);
    if (end > webp.length) return null;
    chunks.push({ type, length, data: webp.subarray(offset + 8, offset + 8 + length) });
    offset = end;
  }
  if (offset !== webp.length) return null;
  return chunks;
}

/**
 * بيقرا بيانات الباكدج من chunk الـ EXIF بالطريقة اللي أي قارئ EXIF بيقراها:
 * ترويسة TIFF، وبعدها الـ IFD فيه مدخل واحد (tag 0x5741) بيقول طول البيانات
 * ومكانها. لو الطول صفر يبقى مفيش بيانات — وده كان بيخلي اسم الباكدج يضيع.
 */
function exifPackOf(exif) {
  if (!exif || exif.length < 22) return { ok: false, error: 'الـ EXIF قصير' };
  if (exif[0] !== 0x49 || exif[1] !== 0x49 || exif[2] !== 0x2a || exif[3] !== 0x00) {
    return { ok: false, error: 'ترويسة الـ EXIF مش TIFF' };
  }
  const ifd = exif.readUInt32LE(4);
  if (ifd + 2 > exif.length) return { ok: false, error: 'مكان الـ IFD غلط' };
  const entries = exif.readUInt16LE(ifd);
  if (entries < 1) return { ok: false, error: 'الـ IFD مفيهوش مدخلات' };
  const entry = ifd + 2;
  const tag = exif.readUInt16LE(entry);
  const count = exif.readUInt32LE(entry + 4);
  const valueAt = exif.readUInt32LE(entry + 8);
  if (tag !== 0x5741) return { ok: false, error: `التاج ${tag.toString(16)} مش تاج الباكدج` };
  if (!count) return { ok: false, error: 'طول بيانات الباكدج صفر' };
  const data = exif.subarray(valueAt, valueAt + count);
  if (data.length !== count) return { ok: false, error: 'بيانات الباكدج مقطوعة' };
  let parsed;
  try {
    parsed = JSON.parse(data.toString('utf8'));
  } catch {
    return { ok: false, error: 'JSON الباكدج مش مقروء' };
  }
  return {
    ok: true,
    pack: parsed['sticker-pack-name'],
    author: parsed['sticker-pack-publisher'],
    emojis: parsed.emojis,
    json: parsed,
  };
}

/** التحقق من الاستيكر قبل الإرسال — بنفك الملف زي ما العميل بيفكه */
function verifySticker(webp, { pack, author } = {}) {
  if (!webp || webp.length < 12) return { ok: false, error: 'الاستيكر فاضي' };
  if (webp.toString('ascii', 0, 4) !== 'RIFF' || webp.toString('ascii', 8, 12) !== 'WEBP') {
    return { ok: false, error: 'الملف مش WebP' };
  }
  const riff = webp.readUInt32LE(4);
  if (riff !== webp.length - 8) return { ok: false, error: `طول RIFF غلط (${riff} والمتوقع ${webp.length - 8})` };
  const chunks = webpChunks(webp);
  if (!chunks) return { ok: false, error: 'chunks الملف مش سليمة' };
  if (!chunks.length || chunks[0].type !== 'VP8X') return { ok: false, error: 'أول chunk مش VP8X' };
  if (!(chunks[0].data[0] & 0x08)) return { ok: false, error: 'علم EXIF مش مولّع في VP8X' };
  if (!chunks.some((c) => c.type === 'VP8 ' || c.type === 'VP8L' || c.type === 'ANMF')) {
    return { ok: false, error: 'مفيش بيانات صورة جوه الملف' };
  }
  const exif = chunks.find((c) => c.type === 'EXIF');
  if (!exif) return { ok: false, error: 'مفيش EXIF جوه الاستيكر' };
  const read = exifPackOf(exif.data);
  if (!read.ok) return read;
  if (pack && String(read.pack) !== String(pack)) {
    return { ok: false, error: `اسم الباكدج اللي رجع "${read.pack}" مش "${pack}"` };
  }
  if (author && String(read.author) !== String(author)) {
    return { ok: false, error: `المؤلف اللي رجع "${read.author}" مش "${author}"` };
  }
  return { ok: true, pack: read.pack, author: read.author, animated: chunks.some((c) => c.type === 'ANMF') };
}

/** نفس التحقق بس بمكتبة webpmux (قارئ WebP حقيقي) — لو مسطبة */
async function verifyWithWebpmux(webp, { pack } = {}) {
  const lib = webpmux();
  if (!lib) return { ok: true, skipped: true };
  try {
    const img = new lib.Image();
    await img.load(webp);
    const exif = img.exif ? Buffer.from(img.exif) : null;
    if (!exif || !exif.length) return { ok: false, error: 'webpmux مش لاقي EXIF' };
    // webpmux بيرجّع الـ EXIF كامل، ولو حاطط "Exif\0\0" في الأول بنشيله
    const start = exif[0] === 0x45 && exif[1] === 0x78 ? exif.indexOf(0x49, 4) : 0;
    const read = exifPackOf(exif.subarray(start));
    if (!read.ok) return { ok: false, error: `webpmux: ${read.error}` };
    if (pack && String(read.pack) !== String(pack)) return { ok: false, error: 'webpmux قرا اسم باكدج تاني' };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `webpmux مش قادر يفتح الملف: ${String(err.message || '').slice(0, 80)}` };
  }
}

/**
 * بيكتب اسم الباكدج جوه الاستيكر: بـ node-webpmux لو مسطبة، ولو مش مسطبة
 * بالكود اللي عندنا. وفي الحالتين بنفك الملف بعد الكتابة ونتأكد إن البيانات
 * بتقرا صح — ولو مش بتقرا، بنرجّع خطأ ومش بنبعت حاجة.
 */
async function writePack(webp, pack, author, extra) {
  const lib = webpmux();
  let out = null;
  let via = '';
  if (lib) {
    try {
      const img = new lib.Image();
      await img.load(webp);
      img.exif = packExif(pack, author, extra);
      out = await img.save(null);
      via = 'webpmux';
    } catch {
      out = null; // بنكمل بالكتابة اليدوية
    }
  }
  if (!out || !out.length) {
    out = withPack(webp, pack, author, extra);
    via = 'بإيدينا';
  }
  const check = verifySticker(out, { pack, author });
  if (!check.ok) return { ok: false, error: `الاستيكر مش سليم بعد كتابة الاسم (${via}): ${check.error}` };
  const cross = await verifyWithWebpmux(out, { pack });
  if (!cross.ok) return { ok: false, error: `التحقق بمكتبة webpmux فشل (${via}): ${cross.error}` };
  return { ok: true, buffer: out, via, animated: check.animated };
}

/**
 * صورة → استيكر WebP ٥١٢×٥١٢ بخلفية شفافة.
 * بيرجع { ok, buffer } أو { ok: false, error }.
 */
async function imageToSticker(buffer, { pack, author, extra, fit = 'contain', blur = 0, text = '' } = {}) {
  const lib = sharp();
  if (!lib) return { ok: false, error: 'مكتبة الصور (sharp) مش مسطبة على السيرفر — شغّل npm install.' };
  if (!buffer || !buffer.length) return { ok: false, error: 'مفيش صورة أشتغل عليها.' };
  if (buffer.length > MAX_INPUT) return { ok: false, error: 'الصورة كبيرة أوي، ابعت صورة أصغر.' };

  let webp;
  try {
    // fit = 'cover' بيقصّر من الأطراف عشان يملأ المربع، و'contain' بيسيب خلفية شفافة
    let pipeline = lib(buffer, { animated: false })
      .rotate() // بنحترم اتجاه صورة الموبايل
      .resize(SIDE, SIDE, { fit, background: { r: 0, g: 0, b: 0, alpha: 0 } });
    if (blur > 0) pipeline = pipeline.blur(Number(blur));
    webp = await pipeline.webp({ quality: 80 }).toBuffer();
    // لو طلع أكبر من الحد بنعيد بجودة أقل
    if (webp.length > MAX_STICKER) {
      let small = lib(buffer, { animated: false })
        .rotate()
        .resize(SIDE, SIDE, { fit, background: { r: 0, g: 0, b: 0, alpha: 0 } });
      if (blur > 0) small = small.blur(Number(blur));
      webp = await small.webp({ quality: 50 }).toBuffer();
    }
  } catch {
    return { ok: false, error: 'مش قادر أقرا الصورة دي، جرّب صورة تانية.' };
  }

  if (webp.length > MAX_STICKER) return { ok: false, error: 'الصورة طلعت كبيرة على واتساب، جرّب صورة أبسط.' };

  // نص على الصورة (بيتكتب بـ Pango جوه sharp، والخط اللي بيدعم العربي)
  if (text) {
    try {
      const font = process.env.STICKER_FONT || 'sans';
      webp = await lib(webp)
        .composite([
          {
            input: {
              text: { text: String(text).slice(0, 120), font: `${font} 40`, rgba: true, dpi: 96, align: 'center' },
            },
            gravity: 'south',
          },
        ])
        .webp({ quality: 80 })
        .toBuffer();
    } catch (err) {
      return { ok: false, error: `مش قادر أكتب النص: ${String(err.message || '').slice(0, 80)}` };
    }
  }

  return writePack(webp, pack, author, extra);
}

/**
 * فيديو → استيكر متحرك (WebP متحرك ٥١٢×٥١٢، أول ٣ ثواني).
 * محتاج ffmpeg على السيرفر.
 */
async function videoToSticker(buffer, { pack, author, extra, seconds = 3, fps = 10, quality = 60, maxBytes = MAX_STICKER } = {}) {
  const sound = require('./soundsticker');
  if (!sound.hasFfmpeg()) return { ok: false, error: 'محتاج ffmpeg على السيرفر عشان أحوّل الفيديو لاستيكر.' };
  if (!buffer || !buffer.length) return { ok: false, error: 'مفيش فيديو أشتغل عليه.' };

  // الفريمات بتتحفظ زي ما هي (libwebp_anim) — مفيش أي تفليح هنا
  const build = async (useFps, useQuality) => {
    const filter =
      `fps=${useFps},scale=${SIDE}:${SIDE}:force_original_aspect_ratio=decrease,` +
      `pad=${SIDE}:${SIDE}:(ow-iw)/2:(oh-ih)/2:color=#00000000`;
    // الملف المؤقت مش pipe:0 — mp4 محتاج مكان يقدر يقرا منه (seek)
    const { stdout } = await sound.runOnFile(
      ['-hide_banner', '-loglevel', 'error', '-i', '%IN%', '-t', String(seconds), '-vf', filter, '-loop', '0',
       '-c:v', 'libwebp_anim', '-q:v', String(useQuality), '-f', 'webp', 'pipe:1'],
      buffer,
      '.mp4'
    );
    return stdout;
  };

  let webp;
  try {
    webp = await build(fps, quality);
    if (!webp || !webp.length) return { ok: false, error: 'الفيديو طلع فاضي.' };
    // نقلل لو عدّى السقف: جودة أقل، وبعدها فريمات أقل كمان
    if (webp.length > maxBytes) webp = await build(fps, 35);
    if (webp.length > maxBytes) webp = await build(Math.max(5, Math.round(fps / 2)), 35);
  } catch (err) {
    return { ok: false, error: `مش قادر أحوّل الفيديو: ${String(err.message || '').slice(0, 120)}` };
  }
  if (!webp || !webp.length) return { ok: false, error: 'الفيديو طلع فاضي.' };
  if (webp.length > maxBytes) return { ok: false, error: 'الفيديو كبير على واتساب — جرّب فيديو أقصر.' };
  return writePack(webp, pack, author, extra);
}

/** سقف الاستيكر اللي بنعدّله — واتساب نفسه بيقبل لحد ميجا */
const MAX_TAKE = 1024 * 1024;

/**
 * استيكر WebP موجود → نفس الاستيكر باسم باكدج ومؤلف جداد.
 * بنستخدم node-webpmux لو مسطبة (بتكتب chunk الـ EXIF وتصلّح أعلام VP8X)،
 * ولو مش مسطبة بنكتب الـ EXIF بإيدينا بنفس withPack — نفس النتيجة من غير
 * ما الأمر يفشل على سيرفر ناقص مكتبة.
 */
async function retake(buffer, { pack, author } = {}) {
  if (!buffer || buffer.length < 12) return { ok: false, error: 'الملف فاضي — ابعت استيكر تاني.' };
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') {
    return { ok: false, error: 'ده مش استيكر WebP — الأمر ده بيشتغل على استيكرات واتساب بس.' };
  }
  if (buffer.length > MAX_TAKE) return { ok: false, error: 'الاستيكر أكبر من حد واتساب (١ ميجا).' };

  try {
    const res = await writePack(buffer, pack, author);
    if (!res.ok) return res;
    if (res.buffer.length > MAX_TAKE) return { ok: false, error: 'الاستيكر طلع أكبر من حد واتساب بعد التعديل.' };
    return res;
  } catch (err) {
    return { ok: false, error: `مش قادر أعدّل الاستيكر: ${String(err.message || '').slice(0, 80)}` };
  }
}

/** استيكر WebP → صورة PNG (أول لقطة لو الاستيكر متحرك) */
async function stickerToImage(buffer) {
  const lib = sharp();
  if (!lib) return { ok: false, error: 'مكتبة الصور (sharp) مش مسطبة على السيرفر — شغّل npm install.' };
  if (!buffer || !buffer.length) return { ok: false, error: 'مفيش استيكر أشتغل عليه.' };
  try {
    const png = await lib(buffer, { animated: false }).png().toBuffer();
    return { ok: true, buffer: png };
  } catch {
    return { ok: false, error: 'مش قادر أحوّل الاستيكر ده لصورة.' };
  }
}

module.exports = {
  hasSharp,
  hasWebpmux,
  quotedInfo,
  mediaOf,
  downloadQuoted,
  imageToSticker,
  videoToSticker,
  webpIsAnimated,
  stickerToImage,
  withPack,
  packExif,
  splitPack,
  writePack,
  webpChunks,
  exifPackOf,
  verifySticker,
  verifyWithWebpmux,
  retake,
  MAX_TAKE,
};
