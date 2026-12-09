'use strict';

/**
 * استيكر بصوت (sound sticker) — اللي واتساب بيسميه audioStickerMessage.
 *
 * فكرته: الاستيكر نفسه ملف WebP والصوت ملف Ogg/Opus، والاتنين بيتحطوا في
 * رسالة واحدة: الحقل ١٣٤ في Message جواه Message جواه stickerMessage،
 * والاستيكر ده شايل الصوت في الحقل ٢٦.
 *
 * مكتبة واتساب اللي عندنا (haydraxbaileys) الـ proto بتاعها واقف عند حقل ١١٤،
 * فأي حقل ١٣٤ بيتشال وهو بيتحول لبايتات. عشان كده بنعمل hook في الذاكرة بس:
 * بنضيف الحقل وقت الإرسال وبنقراه وقت الاستقبال — من غير أي تعديل في node_modules.
 */

const crypto = require('crypto');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const fs = require('fs');

// نسخة كود استيكر الصوت — بتتطبع في اللوج عشان نعرف اللي شغال على السيرفر
const VERSION = 'v14-stest';

const MAX_AUDIO = 950 * 1024; // حد واتساب للصوت جوه الاستيكر
const SIDE = 512;
const AUDIO_MIME = 'audio/ogg; codecs=opus';
const EMOJI = '🔊';
const SIDECAR_CHUNK = 64 * 1024;
/**
 * علامة على كائن الرسالة نفسه: أي Message عليها العلامة دي بيتحوّل وقت التشفير
 * للحقل ١٣٤ بدل stickerMessage. Symbol قابل للعد عشان يفضل مع أي نسخة ({...message}).
 */
const SOUND_STICKER_BYTES = Symbol.for('haydra.sound-sticker.wrapper');
/** tag الحقل ١٣٤ (134 << 3 | 2) */
const SOUND_TAG = Buffer.from([0xb2, 0x08]);

// ------------------------------------------------------------------ ffmpeg

/** مسار ffmpeg: متغير بيئة، وبعده الحزم اللي بتنزّل الملف معاها، وبعده PATH */
let ffmpegBin;
function ffmpeg() {
  if (ffmpegBin !== undefined) return ffmpegBin;
  if (process.env.FFMPEG_PATH) {
    ffmpegBin = process.env.FFMPEG_PATH;
    return ffmpegBin;
  }
  for (const pkg of ['@ffmpeg-installer/ffmpeg', 'ffmpeg-static']) {
    try {
      const found = require(pkg);
      const file = typeof found === 'string' ? found : found && found.path;
      if (file && fs.existsSync(file)) {
        ffmpegBin = file;
        return ffmpegBin;
      }
    } catch {
      /* مش مسطبة — نجرب اللي بعدها */
    }
  }
  ffmpegBin = 'ffmpeg'; // آخر حل: اللي على الجهاز نفسه
  return ffmpegBin;
}

function hasFfmpeg() {
  const bin = ffmpeg();
  if (bin !== 'ffmpeg') return true;
  try {
    const { execFileSync } = require('child_process');
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** بيشغّل ffmpeg ويدخّله الملف من الـ stdin ويرجّع المخرج */
function run(args, input) {
  return new Promise((resolve, reject) => {
    const child = execFile(ffmpeg(), args, { maxBuffer: 96 * 1024 * 1024, encoding: 'buffer' }, (err, stdout, stderr) => {
      if (err) {
        const text = String((stderr && stderr.toString()) || err.message || '').slice(0, 300);
        reject(new Error(text));
        return;
      }
      resolve({ stdout, stderr: String((stderr && stderr.toString()) || '') });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input || Buffer.alloc(0));
  });
}

/**
 * بنشغّل ffmpeg على ملف مؤقت بدل pipe:0.
 * mp4 (وأي حاجة محتاجة تقرا من نص الملف) مش بتشتغل على pipe، وffmpeg بيقول
 * "partial file" — الملف المؤقت بيحل ده. '%IN%' في الوسايط بيتبدل بمسار الملف.
 */
async function runOnFile(args, buffer, ext = '.bin') {
  const name = path.join(os.tmpdir(), `haydra-ff-${process.pid}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  await fs.promises.writeFile(name, buffer);
  try {
    return await run(args.map((a) => (a === '%IN%' ? name : a)), null);
  } finally {
    fs.promises.unlink(name).catch(() => {});
  }
}

/** مدة الصوت بالثواني — من سطر ffmpeg نفسه (من غير ffprobe) */
async function durationOf(buffer) {
  try {
    const { stderr } = await run(['-hide_banner', '-i', 'pipe:0', '-f', 'null', '-'], buffer);
    const match = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
    if (!match) return 0;
    return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  } catch (err) {
    const match = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(String(err.message || ''));
    if (!match) return 0;
    return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  }
}

/** أي صوت → Ogg/Opus مونو ٤٨ كيلو، وتحت حد واتساب */
async function toOpusOgg(buffer) {
  if (!buffer || !buffer.length) return { ok: false, error: 'مفيش صوت أحوّله.' };
  if (!hasFfmpeg()) return { ok: false, error: 'محتاج ffmpeg على السيرفر عشان أحوّل الصوت.' };

  const base = ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-vn', '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-c:a', 'libopus'];
  // الصوت اللي جاي من فيديو (mp4) بيتقرا من ملف مؤقت، لأن pipe بيقول "partial file"
  const fromVideo = isVideoBuffer(buffer);
  const runIn = (args) => (fromVideo ? runOnFile(args.map((a) => (a === 'pipe:0' ? '%IN%' : a)), buffer, '.mp4') : run(args, buffer));
  try {
    for (const bitrate of ['48k', '32k', '24k']) {
      const { stdout } = await runIn([...base, '-b:a', bitrate, '-f', 'ogg', 'pipe:1']);
      if (stdout.length && stdout.length <= MAX_AUDIO) {
        return { ok: true, buffer: stdout, seconds: await durationOf(stdout) };
      }
    }
    // لسه كبير: نقصّ من آخره لحد ما يدخل
    const seconds = await durationOf(buffer);
    const fit = Math.max(1, Math.floor((MAX_AUDIO * 8) / 24000) - 1);
    const take = seconds ? Math.min(seconds, fit) : fit;
    const { stdout } = await runIn([...base, '-b:a', '24k', '-t', String(take), '-f', 'ogg', 'pipe:1']);
    if (stdout.length && stdout.length <= MAX_AUDIO) {
      return { ok: true, buffer: stdout, seconds: await durationOf(stdout), trimmed: true };
    }
    return { ok: false, error: 'الصوت طويل أوي — ابعت مقطع أقصر من ٣٠ ثانية.' };
  } catch (err) {
    return { ok: false, error: `مش قادر أقرا الصوت ده: ${String(err.message || '').slice(0, 120)}` };
  }
}

/** الملف ده فيديو (mp4/mov/3gp...) ولا لأ؟ بنبص على علامة ftyp */
function isVideoBuffer(buffer) {
  if (!buffer || buffer.length < 12) return false;
  return buffer.toString('latin1', 4, 8) === 'ftyp';
}

/** أول فريم من فيديو → PNG */
async function firstFrame(buffer) {
  if (!hasFfmpeg()) return { ok: false, error: 'محتاج ffmpeg على السيرفر عشان أطلّع فريم من الفيديو.' };
  try {
    const { stdout } = await runOnFile(
      ['-hide_banner', '-loglevel', 'error', '-i', '%IN%', '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1'],
      buffer,
      '.mp4'
    );
    if (!stdout.length) return { ok: false, error: 'مش قادر أطلّع صورة من الفيديو ده.' };
    return { ok: true, buffer: stdout };
  } catch (err) {
    return { ok: false, error: `مش قادر أقرا الفيديو: ${String(err.message || '').slice(0, 120)}` };
  }
}

// ------------------------------------------------------------- protobuf

/** varint زي ما protobuf بيكتبه */
function varint(value) {
  const bytes = [];
  let n = Number(value) >>> 0;
  while (n > 127) {
    bytes.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  bytes.push(n);
  return Buffer.from(bytes);
}

const tag = (field, wire) => varint((field << 3) | wire);
const varintField = (field, value) => Buffer.concat([tag(field, 0), varint(value)]);
const bytesField = (field, payload) => Buffer.concat([tag(field, 2), varint(payload.length), payload]);

/**
 * كل الحقول اللي في رسالة protobuf خام: الرقم والنوع والطول.
 * مستخدمة في أمر التشخيص .sdiag عشان نشوف الحقول الغريبة اللي البروتوكول عندنا مش عارفه.
 */
function scanFields(buffer) {
  const out = [];
  if (!buffer || !buffer.length) return out;
  let pos = 0;
  while (pos < buffer.length) {
    let shift = 0;
    let key = 0;
    let byte;
    do {
      if (pos >= buffer.length) return out;
      byte = buffer[pos];
      pos += 1;
      key += (byte & 0x7f) * 2 ** shift;
      shift += 7;
    } while (byte & 0x80);
    const field = Math.floor(key / 8);
    const wire = key & 7;
    if (wire === 0) {
      let value = 0;
      let scale = 1;
      do {
        if (pos >= buffer.length) return out;
        byte = buffer[pos];
        pos += 1;
        value += (byte & 0x7f) * scale;
        scale *= 128;
      } while (byte & 0x80);
      out.push({ field, wire, value });
    } else if (wire === 2) {
      let len = 0;
      shift = 0;
      do {
        if (pos >= buffer.length) return out;
        byte = buffer[pos];
        pos += 1;
        len += (byte & 0x7f) * 2 ** shift;
        shift += 7;
      } while (byte & 0x80);
      const start = pos;
      pos += len;
      if (pos > buffer.length) return out;
      out.push({ field, wire, len, bytes: buffer.subarray(start, pos) });
    } else if (wire === 5) {
      if (pos + 4 > buffer.length) return out;
      out.push({ field, wire, len: 4, bytes: buffer.subarray(pos, pos + 4) });
      pos += 4;
    } else if (wire === 1) {
      if (pos + 8 > buffer.length) return out;
      out.push({ field, wire, len: 8, bytes: buffer.subarray(pos, pos + 8) });
      pos += 8;
    } else {
      return out;
    }
  }
  return out;
}

/** بيدوّر على حقل معيّن في رسالة protobuf خام ويرجّع بياناته */
function scanField(buffer, wanted) {
  let pos = 0;
  while (pos < buffer.length) {
    let shift = 0;
    let key = 0;
    let byte;
    do {
      if (pos >= buffer.length) return null;
      byte = buffer[pos];
      pos += 1;
      key += (byte & 0x7f) * 2 ** shift;
      shift += 7;
    } while (byte & 0x80);
    const field = Math.floor(key / 8);
    const wire = key & 7;
    if (wire === 0) {
      let value = 0;
      let scale = 1;
      do {
        if (pos >= buffer.length) return null;
        byte = buffer[pos];
        pos += 1;
        value += (byte & 0x7f) * scale;
        scale *= 128;
      } while (byte & 0x80);
      if (field === wanted) return { wire, value };
    } else if (wire === 2) {
      let len = 0;
      shift = 0;
      do {
        if (pos >= buffer.length) return null;
        byte = buffer[pos];
        pos += 1;
        len += (byte & 0x7f) * 2 ** shift;
        shift += 7;
      } while (byte & 0x80);
      const payload = buffer.subarray(pos, pos + len);
      pos += len;
      if (field === wanted) return { wire, value: Buffer.from(payload) };
    } else if (wire === 5) {
      pos += 4;
    } else if (wire === 1) {
      pos += 8;
    } else {
      return null;
    }
  }
  return null;
}

/**
 * بيبني الحقل ١٣٤: FutureProofMessage { message { stickerMessage { …, premium=0, emojis, audioMessage } } }
 */
function typeOf(proto, name) {
  return (proto.Message && proto.Message[name]) || proto[name];
}

function buildEnvelope(proto, { stickerMessage, audioMessage }) {
  const Sticker = typeOf(proto, 'StickerMessage');
  const Audio = typeOf(proto, 'AudioMessage');

  // الاستيكر الحقيقي شايل premium=0 والإيموجي قبل حقل الصوت (اتأكدنا من استيكر
  // حقيقي وصله: 24:v0 و 25:b4 وترتيبهم قبل 26). من غيرهم الموبايل مش بيعتبره
  // استيكر بصوت. البروتوكول بتاعنا واقف عند حقل ٢٣، فبنكتبهم بإيدينا.
  const premium = stickerMessage && typeof stickerMessage.premium === 'number' ? stickerMessage.premium : 0;
  const emojis = (stickerMessage && stickerMessage.emojis) || EMOJI;

  // الرسالة الحقيقية بتحدد الأعلام دي صريح (19 و20 و21 بقيمة 0)، فبنعمل زيها
  for (const flag of ['isAvatar', 'isAiSticker', 'isLottie']) {
    if (stickerMessage && (stickerMessage[flag] === null || stickerMessage[flag] === undefined)) {
      stickerMessage[flag] = false;
    }
  }

  // الصوت الحقيقي شايل mediaKeyTimestamp (حقل ١٠) والمكتبة مش بتحطه، فبنحطه
  if (audioMessage && !audioMessage.mediaKeyTimestamp) {
    audioMessage.mediaKeyTimestamp = Math.floor(Date.now() / 1000);
  }

  // المكتبة بتحط contextInfo فاضي على الصوت، وده بيطلع حقل ١٧ بطول صفر
  // مش موجود في الرسالة الحقيقية — فبنشيله.
  if (audioMessage && audioMessage.contextInfo && Object.keys(audioMessage.contextInfo).length === 0) {
    delete audioMessage.contextInfo;
  }

  // بايتات الاستيكر اللي المكتبة عملتها، وبعدها premium وemojis والصوت
  const stickerBytes = Buffer.concat([
    Sticker.encode(stickerMessage).finish(),
    varintField(24, premium), // premium
    bytesField(25, Buffer.from(String(emojis), 'utf8')), // emojis
    bytesField(26, Audio.encode(audioMessage).finish()),
  ]);
  const innerMessage = bytesField(26, stickerBytes); // Message { stickerMessage }
  return bytesField(1, innerMessage); // FutureProofMessage { message }
}

/** بيقرا الحقل ١٣٤ ويرجّعه بشكل رسالة عادية */
function readEnvelope(proto, payload) {
  const futureProof = scanField(payload, 1);
  if (!futureProof) return null;
  const inner = scanField(futureProof.value, 26);
  if (!inner) return null;
  const sticker = typeOf(proto, 'StickerMessage').decode(inner.value);
  const premium = scanField(inner.value, 24);
  const emojis = scanField(inner.value, 25);
  const audio = scanField(inner.value, 26);
  return {
    message: {
      stickerMessage: {
        ...sticker,
        premium: premium ? premium.value : null,
        emojis: emojis ? emojis.value.toString('utf8') : '',
        audioMessage: audio ? typeOf(proto, 'AudioMessage').decode(audio.value) : null,
      },
    },
  };
}

/**
 * hook في الذاكرة على proto.Message:
 * — encode: أي رسالة فيها __audioSticker134 بتتحول للحقل ١٣٤ بدل stickerMessage
 * — decode: الحقل ١٣٤ بيترجع audioStickerMessage بدل ما يضيع
 */
function installHooks(proto) {
  if (!proto || !proto.Message || proto.Message.__haydraSoundSticker) return proto;
  const originalEncode = proto.Message.encode;
  const originalDecode = proto.Message.decode;
  // نسخة مكتبة بشكل تاني (أو proto ناقص): منلمسش أي حاجة خالص،
  // عشان أي استيكر عادي يفضل شغال زي ما هو
  if (typeof originalEncode !== 'function' || typeof originalDecode !== 'function') return proto;

  let Writer;
  try {
    Writer = originalEncode({}).constructor; // protobufjs Writer
  } catch {
    return proto;
  }
  if (typeof Writer !== 'function') return proto;

  proto.Message.encode = function encode(message, writer) {
    // رسالة وصلتنا وعايزين نبعتها زي ما هي بالحرف: بنكتب بايتها الأصلية زي ما هي
    if (message && message.__rawBytes && message.__rawBytes.length) {
      const out = writer || new Writer();
      const raw = Buffer.from(message.__rawBytes);
      // بنكتب البايتات زي ما هي من غير أي طول أو تغليف
      out._push((val, buf, pos) => val.copy(buf, pos), raw.length, raw);
      return out;
    }
    // العلامة على الكائن نفسه (زي المرجع)، أو الحقل الصريح __audioSticker134
    const payload = message && (message[SOUND_STICKER_BYTES] || message.__audioSticker134);
    if (!payload) return originalEncode.call(this, message, writer);
    const clean = { ...message };
    delete clean.__audioSticker134;
    delete clean.stickerMessage; // الاستيكر بيروح جوه ١٣٤
    const out = writer || new Writer();
    originalEncode.call(this, clean, out);
    out.uint32((134 << 3) | 2); // tag الحقل ١٣٤
    out.bytes(payload); // bytes بتكتب الطول لوحدها قبله
    return out;
  };

  proto.Message.decode = function decode(buffer, length) {
    const message = originalDecode.call(this, buffer, length);
    try {
      const view = buffer && buffer.length !== undefined ? buffer : null;
      if (view) {
        // بنسيب قائمة حقول الرسالة الخام عشان أمر .sdiag يعرضها
        message.__fields = scanFields(length === undefined ? view : view.subarray(0, length));
        const stickerField = message.__fields.find((f) => f.field === 26 && f.wire === 2);
        if (stickerField && message.stickerMessage) {
          message.stickerMessage.__fields = scanFields(stickerField.bytes);
          const audioField = message.stickerMessage.__fields.find((f) => f.field === 26 && f.wire === 2);
          if (audioField && message.stickerMessage.audioMessage) {
            message.stickerMessage.audioMessage.__fields = scanFields(audioField.bytes);
          }
        }
      }
      const found = scanField(buffer, 134);
      if (found && found.value) {
        // بنحفظ بايتات الرسالة الأصلية عشان أمر .resend يبعتها زي ما وصلت
        if (view) message.__raw = Buffer.from(length === undefined ? view : view.subarray(0, length));
        const envelope = readEnvelope(proto, found.value);
        if (envelope) {
          message.audioStickerMessage = envelope;
          const inner = envelope.message && envelope.message.stickerMessage;
          if (inner) {
            const innerField = scanField(found.value, 1);
            const msgField = innerField ? scanField(innerField.value, 26) : null;
            if (msgField) inner.__fields = scanFields(msgField.value);
            const audioField = msgField ? scanField(msgField.value, 26) : null;
            if (audioField && inner.audioMessage) inner.audioMessage.__fields = scanFields(audioField.value);
          }
        }
      }
    } catch {
      /* لو الحقل مش مفهوم نسيب الرسالة زي ما هي */
    }
    return message;
  };

  proto.Message.__haydraSoundSticker = true;
  return proto;
}

// ------------------------------------------------------------------ بايتات الواصلة

/**
 * واتساب لما حد يرد على استيكر بصوت، بيحط في الرد صورة الاستيكر بس من غير الصوت
 * (الحقل ١٣٤ بيتشال). فبنحفظ بايتات كل استيكر بصوت بيوصل، مربوطة برقم الرسالة،
 * و.sdiag و.resend بيدوروا عليها بالرقم ده لو الرد مفيهوش الصوت.
 */
const RAW_MAX = 100;
const RAW_FILE = path.join(__dirname, '..', '..', 'data', 'sound-stickers.json');
const rawStore = new Map(); // رقم الرسالة → بايتات
let rawLoaded = false;

function loadRawStore() {
  if (rawLoaded) return;
  rawLoaded = true;
  try {
    const saved = JSON.parse(fs.readFileSync(RAW_FILE, 'utf8'));
    if (Array.isArray(saved)) {
      for (const [id, b64] of saved) {
        if (id && typeof b64 === 'string') rawStore.set(id, Buffer.from(b64, 'base64'));
      }
    }
  } catch {
    /* لسه مفيش ملف */
  }
}

function saveRawStore() {
  try {
    fs.mkdirSync(path.dirname(RAW_FILE), { recursive: true });
    const data = [...rawStore].map(([id, buf]) => [id, buf.toString('base64')]);
    fs.writeFileSync(RAW_FILE, JSON.stringify(data));
  } catch {
    /* مش مشكلة — بيفضل في الذاكرة */
  }
}

/** الأغلفة اللي ممكن الاستيكر ييجي جواها */
const WRAPPERS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'];

/** بايتات الرسالة الأصلية اللي الـ hook حفظها (وبيبص جوه الأغلفة كمان) */
function rawOf(message) {
  if (!message) return null;
  if (message.__raw && message.__raw.length) return message.__raw;
  for (const key of WRAPPERS) {
    const inner = message[key] && message[key].message;
    const found = rawOf(inner);
    if (found) return found;
  }
  return null;
}

/** بيتنادى على كل رسالة واصلة: لو دي استيكر بصوت بيحفظ بايتاتها بالـ id */
function rememberIncoming(msg) {
  loadRawStore();
  const id = msg && msg.key && msg.key.id;
  const raw = rawOf(msg && msg.message);
  if (!id || !raw || !raw.length) return false;
  if (!raw.includes(SOUND_TAG)) return false;
  if (!scanField(raw, 134)) return false;
  rawStore.delete(id);
  rawStore.set(id, Buffer.from(raw));
  while (rawStore.size > RAW_MAX) rawStore.delete(rawStore.keys().next().value);
  saveRawStore();
  return true;
}

/** بايتات استيكر بصوت وصل قبل كده، برقم الرسالة */
function recallRaw(id) {
  loadRawStore();
  return (id && rawStore.get(id)) || null;
}

/** أحدث استيكر بصوت محفوظ (لو رقم الرسالة اللي في الرد مش موجود عندنا) */
function recallRawNewest() {
  loadRawStore();
  const ids = [...rawStore.keys()];
  const id = ids[ids.length - 1];
  if (!id) return null;
  return { id, bytes: rawStore.get(id) };
}

// ------------------------------------------------------ تبديل الميديا (تجارب)

/**
 * حقول «مرجع الرفع» في الاستيكر والصوت — الحقول اللي بتقول للموبايل الملف
 * فين على السيرفر وإزاي يفكّه. دي بالظبط اللي بنبدّلها في تجارب .stest.
 */
const STICKER_MEDIA_FIELDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const AUDIO_MEDIA_FIELDS = [1, 2, 3, 4, 7, 8, 9, 10, 18, 19];

/** خريطة الحقول: رقم الحقل → بايتاته زي ما هي (أول ظهور) */
function fieldMap(bytes) {
  const map = new Map();
  for (const f of scanFields(bytes)) {
    if (map.has(f.field)) continue;
    if (f.wire === 0) map.set(f.field, varintField(f.field, f.value));
    else if (f.bytes) map.set(f.field, Buffer.concat([tag(f.field, f.wire), varint(f.bytes.length), f.bytes]));
  }
  return map;
}

function pickFields(map, numbers) {
  const out = new Map();
  for (const n of numbers) if (map.has(n)) out.set(n, map.get(n));
  return out;
}

/** بيعيد بناء رسالة خام زي ما هي، بس الحقول اللي في الخريطة بتتحط ببايتات غيرها */
function rewriteFields(buffer, replacements) {
  const out = [];
  const used = new Set();
  for (const f of scanFields(buffer)) {
    const rep = replacements.get(f.field);
    if (rep && !used.has(f.field)) {
      used.add(f.field);
      out.push(rep);
      continue;
    }
    if (f.wire === 0) out.push(varintField(f.field, f.value));
    else if (f.bytes) out.push(Buffer.concat([tag(f.field, f.wire), varint(f.bytes.length), f.bytes]));
    else throw new Error(`حقل ${f.field} في الرسالة مش مفهوم.`);
  }
  for (const [field, rep] of replacements) {
    if (rep && !used.has(field)) out.push(rep);
  }
  return Buffer.concat(out);
}

/** مستويات الرسالة الخام: الحقل ١٣٤ ← Message ← stickerMessage ← الصوت */
function layersOf(raw) {
  const top = scanFields(raw);
  const wrapper = top.find((f) => f.field === 134 && f.wire === 2);
  const inner = wrapper ? scanFields(wrapper.bytes).find((f) => f.field === 1 && f.wire === 2) : null;
  const sticker = inner ? scanFields(inner.bytes).find((f) => f.field === 26 && f.wire === 2) : null;
  const stickerFields = sticker ? scanFields(sticker.bytes) : [];
  const audio = stickerFields.find((f) => f.field === 26 && f.wire === 2) || null;
  return { wrapper, inner, sticker, stickerFields, audio };
}

/** مرجع ميديا الاستيكر والصوت في رسالة خام (اللي إحنا رفعناه أو اللي وصلنا) */
function mediaRefsOf(raw) {
  const layers = layersOf(raw);
  if (!layers.sticker) return null;
  return {
    sticker: pickFields(fieldMap(layers.sticker.bytes), STICKER_MEDIA_FIELDS),
    audio: layers.audio ? pickFields(fieldMap(layers.audio.bytes), AUDIO_MEDIA_FIELDS) : new Map(),
  };
}

/**
 * بياخد بايتات استيكر بصوت حقيقي، وبيبدّل مرجع ميديا الاستيكر و/أو الصوت
 * بمرجع بتاعنا — وباقي الرسالة زي ما هي بالحرف.
 * { sticker, audio } = خرائط من mediaRefsOf، وأي واحدة null معناها «سيبها زي ما هي».
 */
function swapMedia(raw, { sticker, audio } = {}) {
  const layers = layersOf(raw);
  if (!layers.sticker) return { ok: false, error: 'الرسالة المحفوظة مش فيها استيكر بصوت.' };
  if (!layers.audio) return { ok: false, error: 'الرسالة المحفوظة مش فيها صوت جوه الاستيكر.' };

  const stickerMap = sticker || new Map();
  const audioMap = audio || new Map();
  if (sticker && !stickerMap.size) return { ok: false, error: 'مفيش مرجع ميديا استيكر عندنا نبدّله.' };
  if (audio && !audioMap.size) return { ok: false, error: 'مفيش مرجع ميديا صوت عندنا نبدّله.' };

  const stickerBytes = rewriteFields(layers.sticker.bytes, stickerMap);
  const audioBytes = rewriteFields(layers.audio.bytes, audioMap);
  const stickerWithAudio = rewriteFields(stickerBytes, new Map([[26, bytesField(26, audioBytes)]]));
  const innerBytes = rewriteFields(layers.inner.bytes, new Map([[26, bytesField(26, stickerWithAudio)]]));
  const envelope = bytesField(1, innerBytes);
  const out = rewriteFields(raw, new Map([[134, bytesField(134, envelope)]]));
  return { ok: true, raw: out, stickerBytes: stickerWithAudio, audioBytes };
}

// ------------------------------------------------------------ نتايج التجارب

const TEST_FILE = path.join(__dirname, '..', '..', 'data', 'stest.json');

/** نتيجة تجربة .stest — عشان .sdiff يعرضها */
function saveTest(name, result) {
  try {
    const all = recallTests();
    all[String(name).toUpperCase()] = { at: Date.now(), ...result };
    fs.mkdirSync(path.dirname(TEST_FILE), { recursive: true });
    fs.writeFileSync(TEST_FILE, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

function recallTests() {
  try {
    const saved = JSON.parse(fs.readFileSync(TEST_FILE, 'utf8'));
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

// ------------------------------------------------------------------ آخر إرسال

/**
 * بنحفظ بايتات آخر استيكر بصوت بعتناه بالظبط (وقت الإرسال، بعد التشفير الصح
 * وقبل ما المكتبة تبعتها) عشان نقدر نقارنها برسالة حقيقية ونشوف إحنا بعتنا إيه.
 */
const OUT_FILE = path.join(__dirname, '..', '..', 'data', 'last-sound-sticker.json');

function saveOutgoing(bytes, extra = {}) {
  try {
    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    fs.writeFileSync(
      OUT_FILE,
      JSON.stringify({ at: Date.now(), bytes: Buffer.from(bytes).toString('base64'), ...extra })
    );
    return true;
  } catch {
    return false;
  }
}

function recallOutgoing() {
  try {
    const saved = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
    if (saved && saved.bytes) {
      return { at: saved.at || 0, bytes: Buffer.from(saved.bytes, 'base64'), jid: saved.jid || null };
    }
  } catch {
    /* لسه مفيش إرسال */
  }
  return null;
}

/** الـ hook راكب فعلاً على النسخة دي؟ */
function hooksReady(proto) {
  return !!(proto && proto.Message && proto.Message.__haydraSoundSticker);
}

// ------------------------------------------------------------------ إرسال

const quietLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, trace: () => {}, child: () => quietLogger };

/** بينزّل ميديا أي رسالة (مش لازم تكون اللي بنرد عليها) */
async function downloadMessage(sock, message) {
  const baileys = await import('haydraxbaileys');
  const download = baileys.downloadMediaMessage || (baileys.default && baileys.default.downloadMediaMessage);
  if (typeof download !== 'function') throw new Error('المكتبة مفيهاش downloadMediaMessage');
  return download(message, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage, logger: quietLogger });
}

/**
 * streamingSidecar للصوت: HMAC-SHA256 مقصوص على ١٠ بايت لكل بلوك ٦٤ كيلو من
 * الملف المشفّر، متسلسل مع الـ ١٦ بايت اللي قبله (والـ IV في أول بلوك).
 * بنعيد التشفير بنفس mediaKey ونقارن البصمة قبل ما نعتمد الناتج.
 */
async function createStreamingSidecar(audio, mediaKey, fileEncSha256) {
  const baileys = await import('haydraxbaileys');
  const getMediaKeys = baileys.getMediaKeys;
  if (typeof getMediaKeys !== 'function') throw new Error('المكتبة مفيهاش getMediaKeys.');
  const { iv, cipherKey, macKey } = await getMediaKeys(Buffer.from(mediaKey), 'audio');
  if (!iv || !cipherKey || !macKey) throw new Error('مش قادر أطلع مفاتيح الصوت.');

  const cipher = crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
  const encrypted = Buffer.concat([cipher.update(audio), cipher.final()]);
  const mac = crypto.createHmac('sha256', macKey).update(iv).update(encrypted).digest().subarray(0, 10);
  const hash = crypto.createHash('sha256').update(encrypted).update(mac).digest();
  const expected = Buffer.from(fileEncSha256);
  if (hash.length !== expected.length || !crypto.timingSafeEqual(hash, expected)) {
    throw new Error('الصوت المشفّر مش مطابق لللي اترفع على السيرفر.');
  }

  const parts = [];
  for (let start = 0; start < encrypted.length; start += SIDECAR_CHUNK) {
    const previous = start === 0 ? iv : encrypted.subarray(start - 16, start);
    const chunk = encrypted.subarray(start, start + SIDECAR_CHUNK);
    parts.push(crypto.createHmac('sha256', macKey).update(previous).update(chunk).digest().subarray(0, 10));
  }
  return Buffer.concat(parts);
}

/** بيرفع الصوت وبيحط عليه streamingSidecar — زي uploadStickerAudio في المرجع */
async function prepareStickerAudio(audioBuffer, uploadOptions) {
  const baileys = await import('haydraxbaileys');
  const prepare = baileys.prepareWAMessageMedia;
  if (typeof prepare !== 'function') throw new Error('المكتبة مفيهاش prepareWAMessageMedia.');
  const media = await prepare({ audio: audioBuffer, mimetype: AUDIO_MIME, seconds: 1 }, uploadOptions);
  const audioMessage = media && media.audioMessage;
  if (!audioMessage || !audioMessage.mediaKey || !audioMessage.fileEncSha256) {
    throw new Error('مش قادر أرفع الصوت.');
  }
  audioMessage.streamingSidecar = await createStreamingSidecar(
    audioBuffer,
    audioMessage.mediaKey,
    audioMessage.fileEncSha256
  );
  return audioMessage;
}

/** استيكر + صوت → رسالة واحدة جاهزة للإرسال */
async function buildSoundSticker(proto, { stickerMessage, audioMessage }) {
  installHooks(proto);
  if (!hooksReady(proto)) {
    throw new Error('نسخة المكتبة دي مش بتدعم استيكر الصوت — باقي الاستيكرات شغالة عادي.');
  }
  const wrapper = buildEnvelope(proto, { stickerMessage, audioMessage });
  // الرسالة اللي بتروح للمكتبة استيكر عادي ١٠٠٪، والحقل ١٣٤ بيتحط وقت التشفير.
  // العلامة بتتحط على كائن الرسالة نفسه عشان المكتبة تشوفه وتكتب mediatype="sticker".
  const mark = (target) => {
    if (target) target[SOUND_STICKER_BYTES] = wrapper;
    return target;
  };
  return { message: { stickerMessage }, wrapper, mark, release: () => {} };
}

/** بصمة الصوت اللي واتساب بيتأكد بيها إن الصوت بتاع الاستيكر */
function soundHash(oggBuffer) {
  return crypto.createHash('sha256').update(oggBuffer).digest('base64');
}

module.exports = {
  VERSION,
  MAX_AUDIO,
  AUDIO_MIME,
  EMOJI,
  SIDE,
  ffmpeg,
  hasFfmpeg,
  toOpusOgg,
  runFfmpeg: run,
  runOnFile,
  isVideoBuffer,
  firstFrame,
  durationOf,
  downloadMessage,
  installHooks,
  hooksReady,
  buildEnvelope,
  readEnvelope,
  buildSoundSticker,
  prepareStickerAudio,
  createStreamingSidecar,
  rememberIncoming,
  recallRaw,
  recallRawNewest,
  STICKER_MEDIA_FIELDS,
  AUDIO_MEDIA_FIELDS,
  fieldMap,
  rewriteFields,
  layersOf,
  mediaRefsOf,
  swapMedia,
  saveTest,
  recallTests,
  saveOutgoing,
  recallOutgoing,
  rawOf,
  SOUND_STICKER_BYTES,
  soundHash,
  scanField,
  scanFields,
};
