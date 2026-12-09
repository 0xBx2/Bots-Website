'use strict';

/**
 * .soundsticker — صورة أو فيديو + صوت = استيكر بصوت (اللي واتساب بيسميه sound sticker).
 *
 * الصورة والصوت مش بيوصلوا في رسالة واحدة من المستخدم، فبناخد اللي هو بيرد عليه
 * وباقي الحاجة من آخر حاجة بعتها في نفس الشات (bot/lib/media-cache.js).
 */

const { quotedInfo, mediaOf, downloadQuoted, imageToSticker } = require('../lib/sticker');
const cache = require('../lib/media-cache');
const sound = require('../lib/soundsticker');

const PACK = 'Haydra';
const AUTHOR = '0xBx2';

const quiet = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, trace: () => {}, child: () => quiet };

const downloadMessage = sound.downloadMessage;

/** صورة أو فيديو أو استيكر → WebP ٥١٢×٥١٢ */
async function toStickerBuffer(buffer, kind, hash) {
  let source = buffer;
  if (kind === 'video') {
    const frame = await sound.firstFrame(buffer);
    if (!frame.ok) return frame;
    source = frame.buffer;
  }
  return imageToSticker(source, { pack: PACK, author: AUTHOR, extra: { 'sound-sha256': hash } });
}

module.exports = {
  name: 'soundsticker',
  aliases: ['استيكر_بصوت', 'sound'],
  category: 'أدوات',
  description: 'صورة أو فيديو + صوت = استيكر بصوت',
  detail:
    'رد على فيديو واكتب .soundsticker — هياخد الفريم والصوت من الفيديو نفسه، مش محتاج تبعت فويس. ' +
    'ولو رد على صورة، هياخد الصوت من آخر صوت بعتّه في الشات (أو رد على الصوت وهياخد آخر صورة). ' +
    'الصوت بيتحول Ogg/Opus على السيرفر بـ ffmpeg، مفيش أي خدمة خارجية. الصوت لازم يبقى قصير (تحت دقيقة تقريبًا).',
  usage: '.soundsticker (رد على فيديو أو صورة أو صوت)',
  examples: ['.soundsticker'],
  async run({ sock, msg, reply }) {
    const jid = msg.key.remoteJid;
    const quoted = quotedInfo(msg);

    let imageBuffer = null;
    let imageKind = null;
    let audioBuffer = null;
    let videoBuffer = null;

    // ١) اللي هو بيرد عليه
    if (quoted) {
      const node = quoted.node || {};
      if (node.audioMessage) {
        audioBuffer = await downloadQuoted(sock, msg, quoted).catch(() => null);
      } else {
        const media = mediaOf(quoted);
        if (media && (media.kind === 'image' || media.kind === 'video' || media.kind === 'sticker')) {
          imageBuffer = await downloadQuoted(sock, msg, quoted).catch(() => null);
          imageKind = media.kind;
          // الفيديو نفسه فيه الصوت — مش محتاجين فويس منفصل
          if (media.kind === 'video') videoBuffer = imageBuffer;
        }
      }
    }

    // الصوت من الفيديو اللي هو بيرد عليه (لو رد على فيديو)
    if (videoBuffer) audioBuffer = videoBuffer;

    // ٢) الباقي من آخر حاجة بعتها في نفس الشات
    if (!imageBuffer) {
      const last = cache.take(msg, ['image', 'video']);
      if (last) {
        imageBuffer = await downloadMessage(sock, last.msg).catch(() => null);
        imageKind = last.kind;
      }
    }
    if (!audioBuffer) {
      const last = cache.take(msg, ['audio']);
      if (last) audioBuffer = await downloadMessage(sock, last.msg).catch(() => null);
    }

    if (!imageBuffer && !audioBuffer) {
      reply('ابعت الصورة (أو الفيديو) والصوت، وبعدها رد على واحد فيهم واكتب .soundsticker.');
      return;
    }
    if (!imageBuffer) {
      reply('محتاج صورة أو فيديو كمان — ابعته الأول وبعدها رد على الصوت واكتب .soundsticker.');
      return;
    }
    if (!audioBuffer) {
      reply('محتاج صوت كمان — ابعت فويس أو ملف صوت، وبعدها رد على الصورة واكتب .soundsticker.');
      return;
    }

    const ogg = await sound.toOpusOgg(audioBuffer);
    if (!ogg.ok) {
      reply(ogg.error);
      return;
    }

    const sticker = await toStickerBuffer(imageBuffer, imageKind, sound.soundHash(ogg.buffer));
    if (!sticker.ok) {
      reply(sticker.error);
      return;
    }

    try {
      const baileys = await import('haydraxbaileys');
      const proto = baileys.proto;
      if (!proto) throw new Error('المكتبة مش مصدّرة proto.');
      sound.installHooks(proto);

      // بنجهّز الميديا بنفس دالة المكتبة اللي أي استيكر عادي بيمشي عليها،
      // لأنها بتحط مع الاستيكر mediaKeyTimestamp و width و height — من غيرهم
      // الموبايل بيقول "Couldn't download sticker" ومش بيعرف ينزّله.
      const prepare = baileys.prepareWAMessageMedia;
      const upload =
        typeof sock.waUploadToServer === 'function'
          ? sock.waUploadToServer
          : typeof sock.uploadMedia === 'function'
            ? sock.uploadMedia.bind(sock)
            : null;
      if (typeof prepare !== 'function' || !upload) {
        reply('نسخة المكتبة اللي على السيرفر ناقصة (prepareWAMessageMedia أو دالة الرفع)، فاستيكر الصوت مش هيشتغل عليها. باقي الاستيكرات شغالة عادي.');
        return;
      }
      const uploadOptions = { upload, logger: quiet, jid, mediaUploadTimeoutMs: 60 * 1000 };
      const visual = await prepare(
        { sticker: sticker.buffer, isAnimated: true, width: 512, height: 512, mimetype: 'image/webp' },
        uploadOptions
      );
      const audioMedia = await prepare(
        { audio: ogg.buffer, mimetype: sound.AUDIO_MIME, ptt: false, seconds: Math.max(1, Math.round(ogg.seconds)) },
        uploadOptions
      );
      if (!visual || !visual.stickerMessage || !audioMedia || !audioMedia.audioMessage) {
        reply('مش قادر أجهّز الميديا — الاستيكر أو الصوت ما اترفعوش صح. جرّب تاني.');
        return;
      }
      visual.stickerMessage.isAnimated = true;
      visual.stickerMessage.stickerSentTs = Date.now();

      const built = await sound.buildSoundSticker(proto, {
        stickerMessage: visual.stickerMessage,
        audioMessage: audioMedia.audioMessage,
      });

      // sendMessage بتمشي على generateWAMessageContent اللي بتصنّف الرسالة من
      // مفاتيحها، وأي شكل مش عارفه بترمي "Invalid media type". فبنبعت من
      // المستوى اللي تحت (relayMessage) اللي بياخد رسالة البروتوكول زي ما هي
      // وبيشفّرها بـ encodeWAMessage — وهناك الـ hook بيحط الحقل ١٣٤.
      if (typeof sock.relayMessage !== 'function') {
        reply('نسخة المكتبة مفيهاش relayMessage، فاستيكر الصوت مش هيتبعت. باقي الاستيكرات شغالة عادي.');
        return;
      }
      const messageId =
        typeof baileys.generateMessageIDV2 === 'function' ? baileys.generateMessageIDV2(sock.user && sock.user.id) : undefined;
      try {
        // استيكر عادي في الشكل — الحقل ١٣٤ بيتحط وقت التشفير جوه المكتبة
        await sock.relayMessage(jid, built.message, { messageId });
      } finally {
        if (typeof built.release === 'function') built.release();
      }
      reply(`تم — استيكر بصوت ${ogg.seconds.toFixed(1)} ثانية 🔊`);
    } catch (err) {
      reply(`مش قادر أبعت الاستيكر: ${String(err.message || '').slice(0, 120)}`);
    }
  },
};
