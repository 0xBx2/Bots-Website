'use strict';

/**
 * .resend — يرد على استيكر بصوت ويبعته تاني في نفس الشات بالبايتات اللي وصلت،
 * من غير أي إعادة بناء.
 *
 * ليه؟ ده اختبار الفرق: لو الاستيكر اللي وصله شغال لما نبعته تاني زي ما هو،
 * يبقى الغلط في بناء الاستيكر بتاعنا. ولو فشل برضه، يبقى المشكلة في التطبيق
 * أو الحساب مش في الكود.
 */

const { quotedInfo } = require('../lib/sticker');
const sound = require('../lib/soundsticker');
const { requireOwner } = require('../lib/owner-guard');

module.exports = {
  name: 'resend',
  aliases: ['اعادة_ارسال'],
  category: 'أدوات',
  description: 'يبعت استيكر بصوت وصله زي ما هو بالحرف',
  detail:
    'رد على أي استيكر بصوت واكتب .resend — البوت يبعته تاني في نفس الشات بنفس البايتات اللي وصلته، ' +
    'من غير أي إعادة بناء. بنستخدمه عشان نعرف: لو النسخة المرجّعة اشتغلت، يبقى بناء الاستيكر بتاعنا هو الغلط. ' +
    'ولو فشلت برضه، يبقى المشكلة في التطبيق أو الحساب.',
  usage: '.resend (رد على استيكر بصوت)',
  examples: ['.resend'],
  async run({ sock, msg, reply, session, fromSelf }) {
    // بيبعت بايتات رسالة حقيقية — لصاحب البوت بس
    if (!requireOwner({ fromSelf }, reply)) return;
    const jid = msg.key.remoteJid;
    const scope = sound.scopeOf({ session, msg });
    const quoted = quotedInfo(msg);
    const node = quoted && quoted.node;
    if (!node) {
      reply('رد على الاستيكر اللي عايز أبعته تاني.');
      return;
    }

    const baileys = await import('haydraxbaileys');
    const proto = baileys.proto;
    if (!proto) {
      reply('المكتبة مش مصدّرة proto.');
      return;
    }
    sound.installHooks(proto);

    const wrapped = node.audioStickerMessage && node.audioStickerMessage.message;
    const sticker = (wrapped && wrapped.stickerMessage) || node.stickerMessage;
    if (!sticker) {
      reply('الرسالة اللي رديت عليها مش استيكر.');
      return;
    }

    // الرد نفسه غالبًا جاي بصورة الاستيكر بس (واتساب بيشيل الصوت)،
    // فبندور على البايتات اللي حفظناها وقت وصول الاستيكر بالـ id
    const stanzaId = (quoted.info && quoted.info.stanzaId) || null;
    let raw = (node.__raw && node.__raw.length ? node.__raw : null) || sound.recallRaw(stanzaId, scope);
    let usedNewest = false;
    if (!raw || !raw.length) {
      // مفيش تطابق للـ id؟ بنبعت أحدث استيكر محفوظ ونقول ده صريح
      const newest = sound.recallRawNewest(scope);
      if (newest) {
        raw = newest.bytes;
        usedNewest = true;
      }
    }
    if (!raw || !raw.length) {
      reply('مفيش البايتات الأصلية للاستيكر ده عندي — لازم يكون وصل للبوت بعد آخر تحديث. ابعتلي استيكر بصوت جديد ورد عليه على طول.');
      return;
    }
    if (typeof sock.relayMessage !== 'function') {
      reply('نسخة المكتبة مفيهاش relayMessage، فمش قادر أبعته زي ما هو.');
      return;
    }

    // الاستيكر بيفضل على الكائن عشان المكتبة تكتب mediatype="sticker" في الـ stanza،
    // والبث نفسه بيروح بالبايتات الأصلية زي ما هي.
    const content = { stickerMessage: sticker, __rawBytes: raw };
    const messageId =
      typeof baileys.generateMessageIDV2 === 'function' ? baileys.generateMessageIDV2(sock.user && sock.user.id) : undefined;
    try {
      await sock.relayMessage(jid, content, { messageId });
      reply(`اتبعت زي ما وصل بالحرف (${raw.length} بايت)${usedNewest ? ' — مفيش تطابق للـ id فبعت أحدث استيكر محفوظ' : ''} · ${sound.VERSION}`);
    } catch (err) {
      reply(`مش قادر أبعته: ${String(err.message || '').slice(0, 120)}`);
    }
  },
};
