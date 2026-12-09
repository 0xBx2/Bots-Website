'use strict';

/**
 * .sdiff — يقارن استيكر بصوت حقيقي وصل بالبوت باللي إحنا بنبنيه، حقل بحقل.
 *
 * الطريقة: بناخد بايتات الاستيكر الحقيقي المحفوظة وقت الوصول، بنفكها لنفس
 * المستويات اللي إحنا بنبنيها (Message ← 134 ← 1 ← 26 ← 26)، وبعدها بنبني
 * نسخة من عندنا بنفس الاستيكر ونفس الصوت ونفكها بنفس الطريقة، وبنقارن
 * أرقام الحقول وترتيبها وأطوالها.
 */

const { quotedInfo } = require('../lib/sticker');
const sound = require('../lib/soundsticker');

const TAG134 = Buffer.from([0xb2, 0x08]);

/** قايمة الحقول بشكل مقروء: 5:v512 يعني حقل رقمه ٥ وقيمته رقم، 3:b32 يعني طوله ٣٢ بايت */
function listOf(fields) {
  if (!fields || !fields.length) return '(فاضي)';
  return fields.map((f) => (f.wire === 0 ? `${f.field}:v${f.value}` : `${f.field}:b${f.len}`)).join(' ');
}

/**
 * بيدور على الصوت جوه الاستيكر. المتوقع إنه في حقل ٢٦، لكن لو واتساب حاطه
 * في حقل تاني بنلاقيه بالشكل بتاعه (أي حقل بيفك كـ AudioMessage فيه مفتاح).
 */
function audioOf(proto, stickerFields) {
  const at26 = stickerFields.find((f) => f.field === 26 && f.wire === 2);
  if (at26) return { field: 26, bytes: at26.bytes };
  for (const f of stickerFields) {
    if (f.wire !== 2 || !f.len || f.len < 20) continue;
    try {
      const audio = proto.Message.AudioMessage.decode(f.bytes);
      if (audio && (audio.mediaKey || audio.directPath)) return { field: f.field, bytes: f.bytes };
    } catch {
      /* مش صوت */
    }
  }
  return null;
}

/** بيفك الرسالة لنفس المستويات اللي بنبنيها */
function structureOf(proto, raw) {
  const top = sound.scanFields(raw);
  const wrapper = top.find((f) => f.field === 134 && f.wire === 2) || null;
  const innerField = wrapper ? sound.scanFields(wrapper.bytes).find((f) => f.field === 1 && f.wire === 2) : null;
  const stickerField = innerField ? sound.scanFields(innerField.bytes).find((f) => f.field === 26 && f.wire === 2) : null;
  const stickerBytes = stickerField ? stickerField.bytes : null;
  const stickerFields = stickerBytes ? sound.scanFields(stickerBytes) : [];
  const audio = audioOf(proto, stickerFields);
  const audioFields = audio ? sound.scanFields(audio.bytes) : [];
  return {
    top,
    wrapper,
    stickerBytes,
    stickerFields,
    audioField: audio ? audio.field : null,
    audioBytes: audio ? audio.bytes : null,
    audioFields,
  };
}

/** الفرق بين قايمتين: الحقول اللي عندنا بس، واللي عندهم بس، والأطوال اللي اتغيرت */
function diffOf(realFields, ourFields) {
  const real = new Map(realFields.map((f) => [f.field, f]));
  const ours = new Map(ourFields.map((f) => [f.field, f]));
  const notes = [];
  for (const [num, f] of real) {
    const mine = ours.get(num);
    if (!mine) {
      notes.push(`حقل ${num} موجود عندهم ومش عندنا`);
    } else if (f.wire !== 0 && mine.len !== f.len) {
      notes.push(`حقل ${num}: طوله عندهم ${f.len} وعندنا ${mine.len}`);
    }
  }
  for (const num of ours.keys()) {
    if (!real.has(num)) notes.push(`حقل ${num} عندنا ومش عندهم`);
  }
  const realOrder = realFields.map((f) => f.field).join(',');
  const ourOrder = ourFields.map((f) => f.field).join(',');
  if (realOrder !== ourOrder && notes.length === 0) notes.push(`الترتيب مختلف: عندهم ${realOrder} · عندنا ${ourOrder}`);
  return notes;
}

async function summary({ msg }) {
  const quoted = quotedInfo(msg);
  const node = quoted && quoted.node;
  if (!node) return ['رد على استيكر بصوت وصل من حد.'];
  const stanzaId = (quoted.info && quoted.info.stanzaId) || null;

  let proto = null;
  try {
    const baileys = await import('haydraxbaileys');
    proto = baileys.proto || null;
    if (proto) sound.installHooks(proto);
  } catch {
    /* بنكمل */
  }
  if (!proto) return ['المكتبة مش موجودة.'];
  if (!proto.Message.StickerMessage || !proto.Message.AudioMessage) return ['البروتوكول مش كامل.'];

  const raw = (node.__raw && node.__raw.length ? node.__raw : null) || sound.recallRaw(stanzaId);
  if (!raw) {
    return ['مفيش بايتات محفوظة للاستيكر ده — لازم يكون وصل للبوت بعد آخر تحديث. ابعت واحد جديد ورد عليه على طول.'];
  }

  // نفك الرسالة الحقيقية (الـ hook بيرجّع الحقل ١٣٤)
  const decoded = proto.Message.decode(raw);
  const envelope = decoded && decoded.audioStickerMessage;
  const realSticker = envelope && envelope.message && envelope.message.stickerMessage;
  let realAudio = realSticker && realSticker.audioMessage;
  if (!realAudio) {
    // لو البروتوكول مافكّوش (الصوت في حقل غير ٢٦) بنفكه من البايتات
    const probe = structureOf(proto, raw);
    if (probe.audioBytes) {
      try {
        realAudio = proto.Message.AudioMessage.decode(probe.audioBytes);
      } catch {
        realAudio = null;
      }
    }
  }
  if (!realSticker) return ['الرسالة المحفوظة مش فيها استيكر بصوت مفهوم.'];

  const real = structureOf(proto, raw);
  const built = await sound.buildSoundSticker(proto, {
    stickerMessage: realSticker,
    audioMessage: realAudio || {},
  });
  const oursRaw = proto.Message.encode(built.mark({ stickerMessage: realSticker })).finish();
  const ours = structureOf(proto, oursRaw);

  const lines = [];
  lines.push(`SDIFF — الحقيقي ${raw.length} بايت · بتاعنا ${oursRaw.length} بايت`);
  lines.push(`  الرسالة: الحقيقي ${listOf(real.top)} · بتاعنا ${listOf(ours.top)}`);
  const msgDiff = diffOf(real.top, ours.top);
  lines.push(`  فرق الرسالة: ${msgDiff.length ? msgDiff.join(' · ') : 'مفيش'}`);

  lines.push(`  الاستيكر الحقيقي: ${listOf(real.stickerFields)}`);
  lines.push(`  الاستيكر بتاعنا: ${listOf(ours.stickerFields)}`);
  const stkDiff = diffOf(real.stickerFields, ours.stickerFields);
  lines.push(`  فرق الاستيكر: ${stkDiff.length ? stkDiff.join(' · ') : 'مفيش'}`);

  lines.push(`  الصوت الحقيقي: ${listOf(real.audioFields)}`);
  lines.push(`  الصوت بتاعنا: ${listOf(ours.audioFields)}`);
  const audDiff = diffOf(real.audioFields, ours.audioFields);
  if (real.audioField !== ours.audioField) {
    audDiff.unshift(`الصوت عندهم في حقل ${real.audioField == null ? '-' : real.audioField} وعندنا في ${ours.audioField == null ? '-' : ours.audioField}`);
  }
  lines.push(`  فرق الصوت: ${audDiff.length ? audDiff.join(' · ') : 'مفيش'}`);

  // قيم مهمة في الاستيكر الحقيقي
  lines.push(
    `  الحقيقي: premium=${realSticker.premium == null ? '-' : realSticker.premium} emoji=${realSticker.emojis || '-'} ` +
      `anim=${realSticker.isAnimated ? 1 : 0} ${realSticker.width || '?'}x${realSticker.height || '?'} ` +
      `mime=${realSticker.mimetype || '-'} len=${realSticker.fileLength || 0}`
  );
  if (realAudio) {
    lines.push(
      `  صوت الحقيقي: mime=${realAudio.mimetype || '-'} sec=${realAudio.seconds || 0} ptt=${realAudio.ptt ? 1 : 0} ` +
        `sidecar=${realAudio.streamingSidecar ? realAudio.streamingSidecar.length + 'ب' : 'مفيش'} len=${realAudio.fileLength || 0}`
    );
  } else {
    lines.push('  صوت الحقيقي: مفيش');
  }
  const host = (url) => {
    try {
      return new URL(String(url)).host;
    } catch {
      return '-';
    }
  };
  lines.push(
    `  وسائط الحقيقي: استيكر ${host(realSticker.url)} ${String(realSticker.directPath || '-').slice(0, 26)} ` +
      `key=${realSticker.mediaKey ? realSticker.mediaKey.length : 0} enc=${realSticker.fileEncSha256 ? realSticker.fileEncSha256.length : 0}`
  );
  if (realAudio) {
    lines.push(
      `  وسائط الصوت: ${host(realAudio.url)} ${String(realAudio.directPath || '-').slice(0, 26)} ` +
        `key=${realAudio.mediaKey ? realAudio.mediaKey.length : 0} enc=${realAudio.fileEncSha256 ? realAudio.fileEncSha256.length : 0}`
    );
  }
  lines.push(`  أول بايتات الحقيقي: ${Buffer.from(raw).subarray(0, 16).toString('hex')}`);
  return lines;
}

module.exports = {
  name: 'sdiff',
  aliases: ['فرق_الصوت'],
  category: 'المطوّر',
  description: 'يقارن استيكر بصوت حقيقي باللي البوت بيبنيه',
  detail:
    'رد على استيكر بصوت وصل للبوت واكتب .sdiff — بيقارن البايتات الحقيقية باللي إحنا بنبنيه حقل بحقل: ' +
    'الترتيب، أرقام الحقول، أطوال القيم، وقيم الميديا. ده بيوريك الفرق بالظبط بدل التخمين.',
  usage: '.sdiff (رد على استيكر بصوت)',
  examples: ['.sdiff'],
  summary,
  async run(ctx) {
    const lines = await summary(ctx);
    ctx.reply(lines.join('\n'));
  },
};
