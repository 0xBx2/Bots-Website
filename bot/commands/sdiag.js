'use strict';

/**
 * .sdiag — تشخيص استيكر بصوت: يرد على استيكر بصوت ويطبع ملخص الرسالة اللي وصلت
 * (الحقول، أنواع الميديا، الهوست، وهل الـ webp متحرك فعلاً) عشان نقارنها باللي بنبعته.
 */

const { quotedInfo, downloadQuoted } = require('../lib/sticker');
const sound = require('../lib/soundsticker');

function hostOf(url) {
  try {
    return new URL(String(url)).host;
  } catch {
    return '-';
  }
}

function lenOf(value) {
  if (!value) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof Uint8Array) return value.length;
  if (typeof value === 'string') return Buffer.byteLength(value);
  return 0;
}

function fieldsLine(obj) {
  const fields = (obj && obj.__fields) || [];
  if (!fields.length) return '  الحقول: مش متسجلة';
  return `  الحقول: ${fields
    .map((f) => (f.wire === 0 ? `${f.field}:v${f.value}` : `${f.field}:b${f.len}`))
    .join(' ')}`;
}

function mediaLine(label, media) {
  if (!media) return `  ${label}: مفيش`;
  const parts = [
    `mime=${media.mimetype || '-'}`,
    `len=${media.fileLength || 0}`,
    `key=${lenOf(media.mediaKey)}`,
    `enc=${lenOf(media.fileEncSha256)}`,
    `host=${hostOf(media.url)}`,
    `dp=${String(media.directPath || '-').slice(0, 18)}`,
  ];
  return `  ${label}: ${parts.join(' ')}`;
}

async function summary({ sock, msg }) {
  const quoted = quotedInfo(msg);
  let node = quoted && quoted.node;
  if (!node) return ['محتاج أرد على استيكر بصوت.'];

  // بايتات الرسالة الأصلية: من الرد نفسه، أو من اللي حفظناه وقت الاستقبال
  // (واتساب بيشيل الحقل ١٣٤ من الرد، فبنسيب نسخة بالـ id وقت الوصول)
  let proto = null;
  try {
    const baileys = await import('haydraxbaileys');
    proto = baileys.proto || null;
    if (proto) sound.installHooks(proto);
  } catch {
    /* المكتبة مش موجودة — بنكمل باللي عندنا */
  }
  const ownRaw = node.__raw && node.__raw.length ? node.__raw : null;
  const stanzaId = (quoted.info && quoted.info.stanzaId) || null;
  let raw = ownRaw || sound.recallRaw(stanzaId) || null;
  let fromStore = !!raw && !ownRaw;
  if (!raw) {
    const newest = sound.recallRawNewest();
    if (newest) {
      raw = newest.bytes;
      fromStore = true;
    }
  }
  if (raw && proto && raw.includes(Buffer.from([0xb2, 0x08]))) {
    try {
      const parsed = proto.Message.decode(raw);
      if (parsed && parsed.audioStickerMessage) node = parsed;
    } catch {
      /* بنكمل باللي عندنا */
    }
  }
  if (!node.stickerMessage && !node.audioStickerMessage) return ['الرسالة اللي رديت عليها مش استيكر.'];

  const wrapped = !!node.audioStickerMessage;
  const sticker = wrapped
    ? node.audioStickerMessage.message && node.audioStickerMessage.message.stickerMessage
    : node.stickerMessage;
  if (!sticker) return ['مش لاقي الاستيكر جوه الرسالة.'];

  const audio = sticker.audioMessage || null;
  // لو الصوت جوه الاستيكر في حقل ٢٦ بس البروتوكول عندنا مش عارفه، بنقوله
  const rawAudioField = ((sticker.__fields || []).find((f) => f.field === 26 && f.wire === 2)) || null;
  const lines = [];
  lines.push(`SDIAG — المسار: ${wrapped ? '134 > 1 > 26' : '26 (استيكر عادي)'}`);
  if (raw) {
    const hasTag = raw.includes(Buffer.from([0xb2, 0x08]));
    const head = Buffer.from(raw).subarray(0, 16).toString('hex');
    lines.push(
      `  الخام: ${raw.length} بايت${fromStore ? ' (محفوظة)' : ''} · 134: ${hasTag ? 'موجود' : 'مش موجود'} · ${head}`
    );
  } else {
    lines.push('  الخام: مش موجود (الرسالة وصلت قبل التحديث أو مش استيكر بصوت)');
  }

  // هل الـ webp متحرك فعلاً؟
  let anim = 'مش قادر أنزّل الاستيكر';
  try {
    const buffer = await downloadQuoted(sock, msg, quoted);
    const raw = Buffer.from(buffer).toString('latin1');
    const frames = (raw.match(/ANMF/g) || []).length;
    anim = frames ? `متحرك (${frames} فريم)` : 'ثابت';
  } catch {
    /* بنسيب الرسالة اللي فوق */
  }
  lines.push(`  الويبب: ${anim} · isAnimated=${sticker.isAnimated ? 1 : 0} · ${sticker.width || '?'}x${sticker.height || '?'}`);

  lines.push(mediaLine('الاستيكر', sticker));
  lines.push(`  premium=${sticker.premium === null || sticker.premium === undefined ? '-' : sticker.premium} emoji=${sticker.emojis || '-'} ts=${sticker.mediaKeyTimestamp || 0}`);
  lines.push(fieldsLine(sticker));

  if (!audio && rawAudioField) {
    lines.push(`  الصوت: حقل 26 موجود (${rawAudioField.len} بايت) بس البروتوكول مش فاكه`);
  } else {
    lines.push(mediaLine('الصوت', audio));
    if (audio) lines.push(`  ptt=${audio.ptt ? 1 : 0} sec=${audio.seconds || 0}`);
    lines.push(fieldsLine(audio || {}));
  }

  return lines;
}

module.exports = {
  name: 'sdiag',
  aliases: ['تشخيص_الصوت'],
  category: 'المطوّر',
  description: 'يشخّص استيكر بصوت',
  detail: 'رد على استيكر بصوت واكتب .sdiag — بيطبع ملخص الرسالة اللي وصلت (الحقول، الميديا، وهل الويبب متحرك).',
  usage: '.sdiag (رد على استيكر بصوت)',
  examples: ['.sdiag'],
  summary,
  async run(ctx) {
    const lines = await summary(ctx);
    ctx.reply(lines.join('\n'));
  },
};
