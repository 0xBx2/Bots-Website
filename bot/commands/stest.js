'use strict';

/**
 * .stest — تلات تجارب مضبوطة عشان نعرف مين اللي بايظ: رفع الاستيكر ولا رفع الصوت.
 *
 * الفكرة: عندنا بايتات استيكر بصوت حقيقي وصل للبوت وبيشتغل على الموبايل.
 * بناخد نفس البايتات بالحرف، وبنبدّل حاجة واحدة بس:
 *
 *   A: ميديا الاستيكر بمرجع بتاعنا (اللي رفعناه من الفيديو) — والصوت الحقيقي زي ما هو.
 *   B: ميديا الصوت بمرجع بتاعنا — والاستيكر الحقيقي زي ما هو.
 *   C: بناء كامل من الأول، نفس أمر .soundsticker.
 *
 * كل تجربة بتبعت رسالة واحدة في نفس الشات. لو A فشلت يبقى رفع الاستيكر هو البايظ،
 * ولو B فشلت يبقى رفع الصوت، ولو الاتنين عدّوا يبقى الغلط في البناء مش في الرفع.
 * النتيجة بتتحفظ وبتظهر في .sdiff.
 */

const { quotedInfo } = require('../lib/sticker');
const sound = require('../lib/soundsticker');

/** بايتات استيكر بصوت حقيقي وصل للبوت: من الرد نفسه، وبعده المحفوظ بالـ id، وبعده أحدث محفوظ */
function realBytesOf(msg) {
  const quoted = quotedInfo(msg);
  const node = quoted && quoted.node;
  const stanzaId = (quoted && quoted.info && quoted.info.stanzaId) || null;
  const own = node && node.__raw && node.__raw.length ? node.__raw : null;
  const saved = own || sound.recallRaw(stanzaId);
  if (saved && saved.length) return { bytes: saved, note: '' };
  const newest = sound.recallRawNewest();
  if (newest) {
    return { bytes: newest.bytes, note: ` — مفيش تطابق للـ id فاستخدمت أحدث محفوظ ${String(newest.id).slice(0, 14)}` };
  }
  return null;
}

module.exports = {
  name: 'stest',
  aliases: ['تجربة_الصوت'],
  category: 'المطوّر',
  description: 'تجارب مضبوطة لاستيكر الصوت: A و B و C',
  detail:
    'كل تجربة بتبعت رسالة واحدة بنفس بايتات استيكر بصوت حقيقي وصل للبوت، وبتغيّر حاجة واحدة بس: ' +
    'A بتغيّر ميديا الاستيكر لمرجع بتاعنا، B بتغيّر ميديا الصوت لمرجع بتاعنا، C بتبني الاستيكر كله من الأول. ' +
    'لو A فشلت يبقى رفع الاستيكر هو البايظ، ولو B فشلت يبقى رفع الصوت. النتيجة بتظهر في .sdiff.',
  usage: '.stest A | B | C',
  examples: ['.stest A', '.stest B', '.stest C'],
  async run(ctx) {
    const { sock, msg, args, reply } = ctx;
    const jid = msg.key.remoteJid;
    const which = String((args && args[0]) || '').trim().toUpperCase();

    // C: بناء كامل من الأول — بنستخدم أمر .soundsticker نفسه عشان التجربة
    // تبقى على نفس الكود اللي بيشتغل فعلًا، مش نسخة تانية ممكن تفرق عنه
    if (which === 'C') {
      const notes = [];
      const startedAt = Date.now();
      const wrapped = { ...ctx, reply: (text) => { notes.push(String(text || '')); ctx.reply(text); } };
      await require('./soundsticker').run(wrapped);
      const out = sound.recallOutgoing();
      const fresh = out && out.at >= startedAt ? out.bytes : null;
      sound.saveTest('C', {
        ok: notes.some((n) => n.startsWith('تم')),
        note: (notes[0] || '').slice(0, 90),
        bytes: fresh ? fresh.toString('base64') : null,
      });
      return;
    }

    if (which !== 'A' && which !== 'B') {
      reply(
        'اكتب .stest A أو .stest B أو .stest C.\n' +
          'A: الاستيكر الحقيقي بميديا استيكر بتاعتنا · B: الاستيكر الحقيقي بميديا صوت بتاعتنا · C: بناء كامل من الأول.'
      );
      return;
    }

    const baileys = await import('haydraxbaileys');
    const proto = baileys.proto;
    if (!proto) {
      reply('المكتبة مش مصدّرة proto.');
      return;
    }
    sound.installHooks(proto);

    const real = realBytesOf(msg);
    if (!real) {
      reply('مفيش بايتات استيكر بصوت محفوظة عندي — لازم يكون وصل للبوت بعد آخر تحديث. ابعت واحد جديد ورد عليه على طول.');
      return;
    }

    // الميديا بتاعتنا = نفس اللي رفعناها في آخر استيكر بصوت بعتناه
    const oursSaved = sound.recallOutgoing();
    if (!oursSaved || !oursSaved.bytes) {
      reply('مفيش إرسال محفوظ للميديا بتاعتنا — ابعت استيكر بصوت من البوت مرة الأول، وبعدها جرّب .stest.');
      return;
    }
    const ours = sound.mediaRefsOf(oursSaved.bytes);
    if (!ours) {
      reply('مش لاقي مرجع ميديا في آخر إرسال بتاعنا.');
      return;
    }

    const swapped = sound.swapMedia(real.bytes, {
      sticker: which === 'A' ? ours.sticker : null,
      audio: which === 'B' ? ours.audio : null,
    });
    if (!swapped.ok) {
      reply(swapped.error);
      return;
    }

    const wrapperField = sound.scanField(real.bytes, 134);
    const envelope = wrapperField ? sound.readEnvelope(proto, wrapperField.value) : null;
    const stickerObj = envelope && envelope.message && envelope.message.stickerMessage;
    if (!stickerObj) {
      reply('مش قادر أقرا الاستيكر المحفوظ.');
      return;
    }
    if (typeof sock.relayMessage !== 'function') {
      reply('نسخة المكتبة مفيهاش relayMessage، فمش قادر أبعت.');
      return;
    }

    const label = which === 'A' ? 'ميديا الاستيكر بتاعتنا + الصوت الحقيقي' : 'الاستيكر الحقيقي + ميديا الصوت بتاعتنا';
    const content = { stickerMessage: stickerObj, __rawBytes: swapped.raw };
    const messageId =
      typeof baileys.generateMessageIDV2 === 'function' ? baileys.generateMessageIDV2(sock.user && sock.user.id) : undefined;
    try {
      await sock.relayMessage(jid, content, { messageId });
      sound.saveTest(which, { ok: true, note: label, bytes: swapped.raw.toString('base64') });
      reply(`تجربة ${which} اتبعتت (${swapped.raw.length} بايت): ${label}${real.note} · ${sound.VERSION}`);
    } catch (err) {
      sound.saveTest(which, { ok: false, note: String(err.message || '').slice(0, 90), bytes: swapped.raw.toString('base64') });
      reply(`تجربة ${which} فشلت في الإرسال: ${String(err.message || '').slice(0, 120)}`);
    }
  },
};
