'use strict';

/**
 * .sdiff — يقارن استيكر بصوت حقيقي وصل بالبوت باللي إحنا بعتناه فعلًا، حقل بحقل.
 *
 * الحقيقي: بايتات الرسالة اللي وصلت (محفوظة وقت الاستقبال برقم الرسالة).
 * بتاعنا: بايتات آخر استيكر بصوت البوت بعته (محفوظة وقت الإرسال قبل ما تتبعت).
 *
 * وبيطبع كمان مراجع الميديا في الاتنين: الهوست، directPath، الطول، وجود المفتاح
 * والتوقيع، وطول الـ sidecar بتاع الصوت — لأن «Couldn't download sticker»
 * معناها إن الموبايل مش قادر ينزّل الميديا، فبنشوف المرجع نفسه.
 */

const { quotedInfo } = require('../lib/sticker');
const sound = require('../lib/soundsticker');

/** قايمة الحقول: 5:v512 حقل رقمه ٥ وقيمته رقم، 3:b32 حقل طوله ٣٢ بايت */
function listOf(fields) {
  if (!fields || !fields.length) return '(فاضي)';
  return fields.map((f) => (f.wire === 0 ? `${f.field}:v${f.value}` : `${f.field}:b${f.len}`)).join(' ');
}

/**
 * بيدور على الصوت جوه الاستيكر: المتوقع حقل ٢٦، ولو واتساب حاطه في حقل تاني
 * بنلاقيه بالشكل بتاعه (أي حقل بيفك كـ AudioMessage فيه مفتاح).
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
  const sticker = stickerBytes ? proto.Message.StickerMessage.decode(stickerBytes) : null;
  const audioMessage = audio ? proto.Message.AudioMessage.decode(audio.bytes) : null;
  return {
    top,
    stickerBytes,
    stickerFields,
    sticker,
    audioField: audio ? audio.field : null,
    audioBytes: audio ? audio.bytes : null,
    audioFields,
    audioMessage,
  };
}

/** الفرق بين قايمتين: الناقص عندنا، الزايد عندنا، والأطوال المختلفة */
function diffOf(realFields, ourFields) {
  const real = new Map(realFields.map((f) => [f.field, f]));
  const ours = new Map(ourFields.map((f) => [f.field, f]));
  const notes = [];
  for (const [num, f] of real) {
    const mine = ours.get(num);
    if (!mine) notes.push(`حقل ${num} موجود عندهم ومش عندنا`);
    else if (f.wire !== 0 && mine.len !== f.len) notes.push(`حقل ${num}: طوله ${f.len} عندهم و${mine.len} عندنا`);
  }
  for (const num of ours.keys()) {
    if (!real.has(num)) notes.push(`حقل ${num} عندنا ومش عندهم`);
  }
  const realOrder = realFields.map((f) => f.field).join(',');
  const ourOrder = ourFields.map((f) => f.field).join(',');
  if (realOrder !== ourOrder && notes.length === 0) notes.push(`الترتيب: ${realOrder} / ${ourOrder}`);
  return notes;
}

function hostOf(url) {
  try {
    return new URL(String(url)).host;
  } catch {
    return '-';
  }
}

/** سطر مرجع الميديا: الهوست، directPath، الطول، المفتاح، التوقيع، وsidecar الصوت */
function mediaLine(label, media, isAudio) {
  if (!media) return `  ${label}: مفيش`;
  const parts = [
    `host=${hostOf(media.url)}`,
    `dp=${media.directPath ? String(media.directPath).slice(0, 28) : 'مفيش'}`,
    `len=${media.fileLength || 0}`,
    `key=${media.mediaKey ? media.mediaKey.length : 'مفيش'}`,
    `enc=${media.fileEncSha256 ? media.fileEncSha256.length : 'مفيش'}`,
    `mime=${media.mimetype || '-'}`,
  ];
  if (isAudio) parts.push(`sidecar=${media.streamingSidecar ? media.streamingSidecar.length : 'مفيش'}`);
  return `  ${label}: ${parts.join(' ')}`;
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

  // الرسالة الحقيقية
  let realRaw = (node.__raw && node.__raw.length ? node.__raw : null) || sound.recallRaw(stanzaId);
  let usedNote = '';
  if (!realRaw) {
    // رقم الرسالة اللي في الرد مش موجود عندنا؟ بنستخدم أحدث استيكر محفوظ ونقول كده
    const newest = sound.recallRawNewest();
    if (newest) {
      realRaw = newest.bytes;
      usedNote = ` · مفيش تطابق للـ id (${stanzaId ? String(stanzaId).slice(0, 14) : 'مفيش'}) فاستخدمت أحدث محفوظ ${String(newest.id).slice(0, 14)}`;
    }
  }
  if (!realRaw) {
    return ['مفيش بايتات محفوظة لأي استيكر بصوت — لازم يكون وصل للبوت بعد آخر تحديث. ابعت واحد جديد ورد عليه على طول.'];
  }
  const real = structureOf(proto, realRaw);
  if (!real.sticker) return ['الرسالة المحفوظة مش فيها استيكر.'];

  // بتاعنا: آخر استيكر بعتناه، أو نسخة مبنية من نفس الاستيكر لو مفيش
  const saved = sound.recallOutgoing();
  let oursRaw = null;
  let oursSource = '';
  if (saved && saved.bytes && saved.bytes.length) {
    oursRaw = saved.bytes;
    const when = saved.at ? new Date(saved.at).toLocaleString('en-GB', { hour12: false }) : '؟';
    oursSource = `آخر إرسال ${when}`;
  } else {
    const built = await sound.buildSoundSticker(proto, {
      stickerMessage: real.sticker,
      audioMessage: real.audioMessage || {},
    });
    oursRaw = proto.Message.encode(built.mark({ stickerMessage: real.sticker })).finish();
    oursSource = 'نسخة مبنية (مفيش إرسال محفوظ)';
  }
  const ours = structureOf(proto, oursRaw);
  if (!ours.sticker) return ['الرسالة اللي بعتناها مش فيها استيكر — شوف الإرسال نفسه.'];

  const lines = [];
  lines.push(`SDIFF — الحقيقي ${realRaw.length} بايت${usedNote} · بتاعنا ${oursRaw.length} بايت (${oursSource})`);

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
    audDiff.unshift(`الصوت عندهم ${real.audioField == null ? '-' : real.audioField} وعندنا ${ours.audioField == null ? '-' : ours.audioField}`);
  }
  lines.push(`  فرق الصوت: ${audDiff.length ? audDiff.join(' · ') : 'مفيش'}`);

  lines.push(mediaLine('استيكر الحقيقي', real.sticker, false));
  lines.push(mediaLine('استيكر بتاعنا', ours.sticker, false));
  lines.push(mediaLine('صوت الحقيقي', real.audioMessage, true));
  lines.push(mediaLine('صوت بتاعنا', ours.audioMessage, true));

  // نتايج تجارب .stest: إيه اللي اتبعت فعلًا في كل تجربة، بمرجع الميديا بتاعها
  const tests = sound.recallTests();
  const done = ['A', 'B', 'C'].filter((key) => tests[key]);
  if (done.length) {
    lines.push('  تجارب .stest:');
    for (const key of done) {
      const test = tests[key];
      const when = test.at ? new Date(test.at).toLocaleTimeString('en-GB', { hour12: false }) : '؟';
      lines.push(`    ${key} (${when}) ${test.ok ? 'اتبعت' : 'فشل'}: ${test.note || '-'}`);
      if (test.bytes) {
        const variant = structureOf(proto, Buffer.from(test.bytes, 'base64'));
        if (variant.sticker) lines.push(mediaLine(`      استيكر ${key}`, variant.sticker, false));
        if (variant.audioMessage) lines.push(mediaLine(`      صوت ${key}`, variant.audioMessage, true));
      }
    }
  }

  return lines;
}

module.exports = {
  name: 'sdiff',
  aliases: ['فرق_الصوت'],
  category: 'المطوّر',
  description: 'يقارن استيكر بصوت حقيقي باللي البوت بعته',
  detail:
    'رد على استيكر بصوت وصل للبوت واكتب .sdiff — بيقارن بايتات الرسالة الحقيقية ببايتات آخر استيكر بصوت ' +
    'البوت بعته، حقل بحقل: الترتيب، أرقام الحقول، أطوال القيم، ومراجع الميديا (الهوست، directPath، الطول، ' +
    'المفتاح، التوقيع، وطول الـ sidecar).',
  usage: '.sdiff (رد على استيكر بصوت)',
  examples: ['.sdiff'],
  summary,
  async run(ctx) {
    const lines = await summary(ctx);
    ctx.reply(lines.join('\n'));
  },
};
