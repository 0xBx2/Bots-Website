'use strict';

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
 * بيكتب اسم الباكدج والمؤلف جوه الاستيكر.
 * بنقرا chunks الملف ونحط EXIF بعد VP8X ونولّع علمه، وبعدها نصلّح طول RIFF.
 */
function withPack(webp, pack, author) {
  const json = JSON.stringify({
    'sticker-pack-id': 'com.haydra.bot',
    'sticker-pack-name': String(pack || 'Haydra'),
    'sticker-pack-publisher': String(author || 'haydraxbot'),
    emojis: ['🙂'],
  });
  const exif = webpChunk('EXIF', Buffer.concat([EXIF_TEMPLATE, Buffer.from(json, 'utf8')]));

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

/**
 * صورة → استيكر WebP ٥١٢×٥١٢ بخلفية شفافة.
 * بيرجع { ok, buffer } أو { ok: false, error }.
 */
async function imageToSticker(buffer, { pack, author } = {}) {
  const lib = sharp();
  if (!lib) return { ok: false, error: 'مكتبة الصور (sharp) مش مسطبة على السيرفر — شغّل npm install.' };
  if (!buffer || !buffer.length) return { ok: false, error: 'مفيش صورة أشتغل عليها.' };
  if (buffer.length > MAX_INPUT) return { ok: false, error: 'الصورة كبيرة أوي، ابعت صورة أصغر.' };

  let webp;
  try {
    webp = await lib(buffer, { animated: false })
      .rotate() // بنحترم اتجاه صورة الموبايل
      .resize(SIDE, SIDE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 80 })
      .toBuffer();
    // لو طلع أكبر من الحد بنعيد بجودة أقل
    if (webp.length > MAX_STICKER) {
      webp = await lib(buffer, { animated: false })
        .rotate()
        .resize(SIDE, SIDE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 50 })
        .toBuffer();
    }
  } catch {
    return { ok: false, error: 'مش قادر أقرا الصورة دي، جرّب صورة تانية.' };
  }

  if (webp.length > MAX_STICKER) return { ok: false, error: 'الصورة طلعت كبيرة على واتساب، جرّب صورة أبسط.' };
  return { ok: true, buffer: withPack(webp, pack, author) };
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

module.exports = { hasSharp, quotedInfo, mediaOf, downloadQuoted, imageToSticker, stickerToImage, withPack };
