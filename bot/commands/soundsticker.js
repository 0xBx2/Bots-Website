'use strict';

/**
 * .soundsticker — صورة أو فيديو + صوت = استيكر بصوت (اللي واتساب بيسميه sound sticker).
 *
 * الصورة والصوت مش بيوصلوا في رسالة واحدة من المستخدم، فبناخد اللي هو بيرد عليه
 * وباقي الحاجة من آخر حاجة بعتها في نفس الشات (bot/lib/media-cache.js).
 */

const {
  quotedInfo,
  mediaOf,
  downloadQuoted,
  imageToSticker,
  videoToSticker,
  webpIsAnimated,
  verifySticker,
  splitPack,
} = require('../lib/sticker');
const cache = require('../lib/media-cache');
const sound = require('../lib/soundsticker');

// واتساب بيقبل الاستيكر المتحرك لحد ٥٠٠ كيلو — بنسيب مساحة أمان
const MAX_ANIMATED = 480 * 1024;
const ANIM_SECONDS = 2;
const ANIM_FPS = 10;

const quiet = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, trace: () => {}, child: () => quiet };

const downloadMessage = sound.downloadMessage;

/** صورة أو فيديو أو استيكر → WebP ٥١٢×٥١٢ (متحرك لو المصدر فيديو) */
async function toStickerBuffer(buffer, kind, hash, pack, author) {
  const extra = { 'sound-sha256': hash };
  if (kind === 'video') {
    // الفيديو بيتحوّل لاستيكر متحرك بفريماته — استيكرات الصوت في واتساب جاية من فيديو
    const anim = await videoToSticker(buffer, {
      pack,
      author,
      extra,
      seconds: ANIM_SECONDS,
      fps: ANIM_FPS,
      maxBytes: MAX_ANIMATED,
    });
    if (anim.ok && webpIsAnimated(anim.buffer)) return anim;
    // لو ffmpeg مش موجود أو فشل: فريم واحد أحسن من مفيش
    const frame = await sound.firstFrame(buffer);
    if (!frame.ok) return anim.ok ? anim : frame;
    return imageToSticker(frame.buffer, { pack, author, extra });
  }
  return imageToSticker(buffer, { pack, author, extra });
}

module.exports = {
  name: 'soundsticker',
  aliases: ['استيكر_بصوت', 'sound'],
  category: 'أدوات',
  description: 'صورة أو فيديو + صوت = استيكر بصوت',
  detail:
    'رد على فيديو واكتب .soundsticker — الفيديو نفسه بيتحول استيكر متحرك بصوته، مش محتاج تبعت فويس. ' +
    'ولو رد على صورة، هياخد الصوت من آخر صوت بعتّه في الشات (أو رد على الصوت وهياخد آخر صورة). ' +
    'الصوت بيتحول Ogg/Opus على السيرفر بـ ffmpeg، مفيش أي خدمة خارجية. الصوت لازم يبقى قصير (تحت دقيقة تقريبًا).',
  usage: '.soundsticker (رد على فيديو أو صورة أو صوت) [الباكدج | المؤلف]',
  examples: ['.soundsticker', '.soundsticker باكدج حَيدرة | 0xBx2'],
  async run({ sock, msg, args, reply }) {
    // اسم الباكدج والمؤلف زي .sticker بالحرف: Haydra / 0xBx2، وأي اسم يكتبه بيتاخد
    const { pack, author } = splitPack((args || []).join(' '));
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

    const sticker = await toStickerBuffer(imageBuffer, imageKind, sound.soundHash(ogg.buffer), pack, author);
    if (!sticker.ok) {
      reply(sticker.error);
      return;
    }
    // بنقرا بيانات الباكدج من الملف اللي هيروح فعلًا قبل أي إرسال — لو مش راجعة
    // صح مش بنبعت، عشان ما نبعتش استيكر واتساب مش هيعرف يقراه
    const packCheck = verifySticker(sticker.buffer, { pack, author });
    if (!packCheck.ok) {
      reply(`مش هبعت الاستيكر: بيانات الباكدج مش راجعة صح (${packCheck.error})`);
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
      // بنقرا من الملف نفسه: متحرك ولا ساكن. العلم لازم يطابق البايتات.
      const animated = webpIsAnimated(sticker.buffer);

      // نفس ترتيب المرجع: الاتنين بيترفعوا مع بعض، والصوت بياخد streamingSidecar
      const [visual, audioMessage] = await Promise.all([
        prepare({ sticker: sticker.buffer, isAnimated: animated, width: 512, height: 512 }, uploadOptions),
        sound.prepareStickerAudio(ogg.buffer, uploadOptions),
      ]);
      if (!visual || !visual.stickerMessage) {
        reply('مش قادر أرفع الاستيكر — جرّب تاني.');
        return;
      }
      audioMessage.seconds = Math.max(1, Math.ceil(ogg.seconds));

      if (typeof baileys.generateWAMessageFromContent !== 'function') {
        reply('نسخة المكتبة مفيهاش generateWAMessageFromContent، فاستيكر الصوت مش هيتبعت. باقي الاستيكرات شغالة عادي.');
        return;
      }
      const message = baileys.generateWAMessageFromContent(jid, visual, { userJid: sock.user && sock.user.id });
      const content = message && message.message;
      if (!content || !content.stickerMessage || !message.key || !message.key.id) {
        reply('مش قادر أجهّز الرسالة — جرّب تاني.');
        return;
      }
      content.stickerMessage.isAnimated = animated;
      content.stickerMessage.stickerSentTs = Date.now();

      // stickerMessage بيفضل على الكائن عشان المكتبة تكتب mediatype="sticker" في الـ stanza،
      // ووقت التشفير بيتشال ويتحط مكانه الحقل ١٣٤.
      const built = await sound.buildSoundSticker(proto, {
        stickerMessage: content.stickerMessage,
        audioMessage,
      });
      built.mark(content);

      if (typeof sock.relayMessage !== 'function') {
        reply('نسخة المكتبة مفيهاش relayMessage، فاستيكر الصوت مش هيتبعت. باقي الاستيكرات شغالة عادي.');
        return;
      }
      // بنحفظ البايتات اللي هتتبعت بالظبط قبل الإرسال، عشان .sdiff يقدر
      // يقارنها برسالة حقيقية ويشوف إحنا بعتنا إيه فعلًا
      try {
        sound.saveOutgoing(proto.Message.encode(content).finish(), { jid });
      } catch {
        /* مش مشكلة — المقارنة بس */
      }
      try {
        await sock.relayMessage(jid, content, { messageId: message.key.id });
      } finally {
        if (typeof built.release === 'function') built.release();
      }
      // بنقول المسار اللي اتبنى بيه: الفيديو بيتحول بـ ffmpeg، والصورة بـ sharp،
      // والباكدج بيتكتب بإيدينا (مش محتاجين node-webpmux في المسار ده)
      const via = imageKind === 'video' ? 'فيديو+ffmpeg' : 'صورة+sharp';
      reply(
        `تم — استيكر بصوت ${ogg.seconds.toFixed(1)} ثانية 🔊 · ${pack} / ${author} · ${via} · ${sound.VERSION}`
      );
    } catch (err) {
      reply(`مش قادر أبعت الاستيكر: ${String(err.message || '').slice(0, 120)}`);
    }
  },
};
