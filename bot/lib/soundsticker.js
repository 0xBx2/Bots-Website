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
const VERSION = 'v15-scope';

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

// حد زمني وحد للحجم على أي تحويل: ffmpeg اللي بيهنج ما يفضلش ماسك مكان في الطابور
const FF_TIMEOUT_MS = Number(process.env.FFMPEG_TIMEOUT_SECONDS || 90) * 1000;
const FF_MAX_INPUT_BYTES = Number(process.env.FFMPEG_MAX_INPUT_MB || 64) * 1024 * 1024;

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
/** بيشغّل ffmpeg ويدخّله الملف من الـ stdin ويرجّع المخرج */
function run(args, input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.alloc(0);
  if (buf.length > FF_MAX_INPUT_BYTES) {
    return Promise.reject(new Error(`الملف أكبر من حد التحويل (${Math.round(FF_MAX_INPUT_BYTES / 1048576)} ميجا)`));
  }
  return new Promise((resolve, reject) => {
    const child = execFile(
      ffmpeg(),
      args,
      { maxBuffer: 96 * 1024 * 1024, encoding: 'buffer', timeout: FF_TIMEOUT_MS, killSignal: 'SIGKILL' },
      (err, stdout, stderr) => {
        if (err) {
          if (err.killed || err.signal) {
            reject(new Error(`ffmpeg وقف — أخد وقت أطول من ${Math.round(FF_TIMEOUT_MS / 1000)} ثانية`));
            return;
          }
          const text = String((stderr && stderr.toString()) || err.message || '').slice(0, 300);
          reject(new Error(text));
          return;
        }
        resolve({ stdout, stderr: String((stderr && stderr.toString()) || '') });
      }
    );
    child.stdin.on('error', () => {});
    child.stdin.end(buf);
  });
}

/**
 * بنشغّل ffmpeg على ملف مؤقت بدل pipe:0.
 * mp4 (وأي حاجة محتاجة تقرا من نص الملف) مش بتشتغل على pipe، وffmpeg بيقول
 * "partial file" — الملف المؤقت بيحل ده. '%IN%' في الوسايط بيتبدل بمسار الملف.
 */
async function runOnFile(args, buffer, ext = '.bin') {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.alloc(0);
  if (buffer.length > FF_MAX_INPUT_BYTES) {
    throw new Error(`الملف أكبر من حد التحويل (${Math.round(FF_MAX_INPUT_BYTES / 1048576)} ميجا)`);
  }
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
      const found = scanField(buffer, 134);
      if (found && found.value) {
        // بنحفظ بايتات الرسالة الأصلية عشان أمر .resend يبعتها زي ما وصلت
        if (view) message.__raw = Buffer.from(length === undefined ? view : view.subarray(0, length));
        const envelope = readEnvelope(proto, found.value);
        if (envelope) message.audioStickerMessage = envelope;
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
 * و.resend بيدور عليها بالرقم ده لو الرد مفيهوش الصوت.
 */
const RAW_PER_CHAT = 20; // أقصى عدد استيكرات محفوظة في الشات الواحد
const RAW_MAX_CHATS = 200; // أقصى عدد شاتات محفوظة في الملف
// سقوف الحجم: الاستيكر الواحد، والمجموع كله على الديسك
const RAW_MAX_ITEM_BYTES = Number(process.env.SOUND_STICKER_ITEM_MB || 2) * 1024 * 1024;
const RAW_MAX_TOTAL_BYTES = Number(process.env.SOUND_STICKER_MAX_MB || 32) * 1024 * 1024;
const RAW_FILE = process.env.SOUND_STICKER_FILE || path.join(__dirname, '..', '..', 'data', 'sound-stickers.json');

/**
 * البايتات بتتحفظ مربوطة بـ (الجلسة + الشات + رقم الرسالة). مفيش أي مفتاح عام:
 * استيكر شات ما بيتقراش من شات تاني، واستيكر رقم ما بيتقراش من رقم تاني.
 */
const rawStore = new Map(); // "session|chat" → Map(رقم الرسالة → بايتات)
let rawLoaded = false;
let rawBytes = 0; // مجموع البايتات المحفوظة — عشان السقف

/** مفتاح التخزين من النطاق — من غير نطاق كامل بيرجّع null (مش بنحفظ ولا بنقرا) */
function scopeKey(scope) {
  const session = scope && (scope.session || scope.sessionId);
  const chat = scope && (scope.chat || scope.jid);
  if (!session || !chat) return null;
  return `${String(session)}|${String(chat)}`;
}

/** النطاق من سياق الأمر: الجلسة + الشات */
function scopeOf(ctx) {
  const msg = ctx && ctx.msg;
  const session = ctx && ctx.session;
  return {
    session: session && (session.id || session),
    chat: msg && msg.key && msg.key.remoteJid,
  };
}

let rewriteTimer = null;
let rawDirty = false;

/**
 * إعادة كتابة الملف بعد التقليم: مش فورًا مع كل استيكر (الملف ممكن يوصل ٣٢ ميجا
 * فكانت بتوقّف البوت لحظة كل مرة)، لكن مؤجلة ثواني وتتجمّع، وبتتكتب كمان عند الإغلاق.
 */
function scheduleRewrite() {
  rawDirty = true;
  if (rewriteTimer) return;
  rewriteTimer = setTimeout(() => {
    rewriteTimer = null;
    if (rawDirty) {
      rawDirty = false;
      rewriteRawStore();
    }
  }, 5000);
  rewriteTimer.unref?.();
}

function flushRawStore() {
  if (rawDirty) {
    rawDirty = false;
    rewriteRawStore();
  }
}

process.on('exit', flushRawStore);

/** نفس حدود التقليم بتتطبق على اللي اتحمّل من الملف (ملف كبر قبل كده مثلًا) */
function enforceRawCaps(protectKey) {
  let pruned = false;
  for (const map of rawStore.values()) {
    while (map.size > RAW_PER_CHAT) {
      const oldest = map.keys().next().value;
      rawBytes -= map.get(oldest).length;
      map.delete(oldest);
      pruned = true;
    }
  }
  while (rawStore.size > RAW_MAX_CHATS) {
    const oldestKey = rawStore.keys().next().value;
    for (const buf of rawStore.get(oldestKey).values()) rawBytes -= buf.length;
    rawStore.delete(oldestKey);
    pruned = true;
  }
  while (rawBytes > RAW_MAX_TOTAL_BYTES && rawStore.size > 1) {
    const oldestKey = rawStore.keys().next().value;
    if (oldestKey === protectKey) break;
    for (const buf of rawStore.get(oldestKey).values()) rawBytes -= buf.length;
    rawStore.delete(oldestKey);
    pruned = true;
  }
  if (rawBytes < 0) rawBytes = 0;
  return pruned;
}

function loadRawStore() {
  if (rawLoaded) return;
  rawLoaded = true;
  let text = '';
  try {
    text = fs.readFileSync(RAW_FILE, 'utf8');
  } catch {
    return; // لسه مفيش ملف
  }

  const add = (key, id, b64) => {
    if (!key || !id || typeof b64 !== 'string' || !key.includes('|')) return;
    let map = rawStore.get(key);
    if (!map) {
      map = new Map();
      rawStore.set(key, map);
    }
    const buf = Buffer.from(b64, 'base64');
    if (map.has(id)) rawBytes -= map.get(id).length;
    map.set(id, buf);
    rawBytes += buf.length;
  };

  // الشكل الجديد: سطر لكل استيكر. الشكل القديم: كائن JSON واحد — بنقراه كمان.
  let legacy = null;
  try {
    legacy = JSON.parse(text);
  } catch {
    legacy = null;
  }

  if (legacy && typeof legacy === 'object' && !Array.isArray(legacy)) {
    for (const [key, list] of Object.entries(legacy)) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!Array.isArray(item)) continue;
        add(key, item[0], item[1]);
      }
    }
    // الملف القديم كان كائن JSON واحد — بنحوّله لسطر لكل استيكر مرة واحدة،
    // وإلا أول إضافة جديدة كانت هتخلي الملف مش JSON سليم والقديم يضيع
    rewriteRawStore();
    return;
  }

  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const item = JSON.parse(trimmed);
      if (Array.isArray(item) && item.length >= 3) add(item[0], item[1], item[2]);
    } catch {
      /* سطر مقطوع — بنعديه */
    }
  }
  if (enforceRawCaps('')) scheduleRewrite();
}

/** كتابة الملف كله — بتتنادى وقت التقليم بس، مش مع كل استيكر */
function rewriteRawStore() {
  try {
    fs.mkdirSync(path.dirname(RAW_FILE), { recursive: true });
    const lines = [];
    for (const [key, map] of rawStore) {
      for (const [id, buf] of map) lines.push(JSON.stringify([key, id, buf.toString('base64')]));
    }
    const tmp = `${RAW_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, lines.length ? lines.join('\n') + '\n' : '');
    fs.renameSync(tmp, RAW_FILE);
  } catch {
    /* مش مشكلة — بيفضل في الذاكرة */
  }
}

/** استيكر واحد بس بيتضاف في آخر الملف — من غير ما نعيد كتابة الباقي */
function appendRaw(key, id, buf) {
  try {
    fs.mkdirSync(path.dirname(RAW_FILE), { recursive: true });
    fs.appendFileSync(RAW_FILE, JSON.stringify([key, id, buf.toString('base64')]) + '\n');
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

/**
 * بيتنادى على كل رسالة واصلة: لو دي استيكر بصوت بيحفظ بايتاتها بالـ id،
 * جوه نطاق الجلسة والشات بس.
 */
function rememberIncoming(msg, scope) {
  const key = scopeKey(scope);
  if (!key) return false; // من غير نطاق واضح مش بنحفظ أي حاجة
  loadRawStore();
  const id = msg && msg.key && msg.key.id;
  const raw = rawOf(msg && msg.message);
  if (!id || !raw || !raw.length) return false;
  if (!raw.includes(SOUND_TAG)) return false;
  if (!scanField(raw, 134)) return false;
  // استيكر أكبر من السقف مش بنحفظه — البايتات بتتحفظ base64 فبتكبر على الديسك
  if (raw.length > RAW_MAX_ITEM_BYTES) return false;

  const bytes = Buffer.from(raw);
  let map = rawStore.get(key);
  if (!map) {
    map = new Map();
    rawStore.set(key, map);
  }
  const existed = map.has(id);
  if (existed) rawBytes -= map.get(id).length;
  map.delete(id);
  map.set(id, bytes);
  rawBytes += bytes.length;

  const pruned = enforceRawCaps(key);

  // التقليم: إعادة كتابة مؤجلة ومجمّعة. غير كده بنضيف سطر واحد (ومش بنكرر نفس الرقم)
  if (pruned || rawDirty) scheduleRewrite();
  else if (!existed) appendRaw(key, id, bytes);
  return true;
}

/** بايتات استيكر بصوت وصل قبل كده في نفس الجلسة ونفس الشات، برقم الرسالة */
function recallRaw(id, scope) {
  const key = scopeKey(scope);
  if (!key) return null;
  loadRawStore();
  const map = rawStore.get(key);
  return (id && map && map.get(id)) || null;
}

/**
 * أحدث استيكر بصوت محفوظ — في نفس الجلسة ونفس الشات بس.
 * (لو رقم الرسالة اللي في الرد مش موجود عندنا)
 */
function recallRawNewest(scope) {
  const key = scopeKey(scope);
  if (!key) return null;
  loadRawStore();
  const map = rawStore.get(key);
  if (!map || !map.size) return null;
  const ids = [...map.keys()];
  const id = ids[ids.length - 1];
  return { id, bytes: map.get(id) };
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

/** بيمسح بايتات استيكرات جلسة خلاص (بعد حذف الرقم) */
function forgetSession(sessionId) {
  const id = String(sessionId || '');
  if (!id) return 0;
  loadRawStore();
  let touched = 0;
  for (const [key, map] of rawStore) {
    if (!key.startsWith(`${id}|`)) continue;
    for (const bytes of map.values()) rawBytes -= bytes.length;
    rawStore.delete(key);
    touched += 1;
  }
  if (touched) scheduleRewrite();
  return touched;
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
  RAW_PER_CHAT,
  RAW_MAX_CHATS,
  RAW_MAX_ITEM_BYTES,
  RAW_MAX_TOTAL_BYTES,
  RAW_FILE,
  flushRawStore,
  forgetSession,
  scopeOf,
  scopeKey,
  rawOf,
  SOUND_STICKER_BYTES,
  soundHash,
  scanField,
};
