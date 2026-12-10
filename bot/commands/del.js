'use strict';

const { groupGuard, accountJids, bareJid } = require('../lib/group');

/**
 * الرسالة اللي بنرد عليها بتاعت البوت نفسه؟
 *
 * قبل كده كنا بنقارن رقم صاحب الرسالة برقم البوت (userOf). ده كان بيفشل في
 * جروبات الـ LID: العضو بيظهر 2659...@lid مش رقم تليفون، فالمقارنة عمرها ما
 * بتتطابق وfromMe بيفضل false فالمسح ما بيحصلش.
 *
 * دلوقتي: بنشوف أول حاجة لو الكي نفسه فيه fromMe (لو المكتبة بعتته)، وبعدها
 * بنقارن كل أشكال حساب البوت زي ما السوكيت بيقولهم — الرقم (@s.whatsapp.net)
 * والـ LID (@lid) — مش الرقم بس.
 */
function isOwnMessage(sock, info) {
  if (typeof info.fromMe === 'boolean') return info.fromMe;
  const quotedFrom = bareJid(info.participant || info.participantAlt || '');
  if (!quotedFrom) return false;
  return accountJids(sock)
    .map(bareJid)
    .filter(Boolean)
    .includes(quotedFrom);
}

module.exports = {
  name: 'del',
  aliases: ['امسح'],
  category: 'إدارة الجروبات',
  description: 'يمسح رسالة من الجروب',
  detail: 'اعمل رد على الرسالة اللي عايز تمسحها واكتب الأمر. لازم أنا أكون أدمن.',
  usage: '.del (رد على الرسالة)',
  examples: ['.del'],
  async run({ sock, msg, reply, fromSelf }) {
    const g = await groupGuard({ sock, msg, reply, fromSelf });
    if (!g) return;
    const info =
      (msg.message && msg.message.extendedTextMessage && msg.message.extendedTextMessage.contextInfo) || {};
    if (!info.stanzaId) return reply('اعمل رد على الرسالة اللي عايز تمسحها واكتب الأمر.');

    const fromMe = isOwnMessage(sock, info);
    const quotedFrom = bareJid(info.participant || info.participantAlt || '');

    // مش بتاعت البوت ومش عارفين مين صاحبها؟ مش بنبعت طلب مسح أعمى
    if (!fromMe && !quotedFrom) {
      return reply('مش قادر أحدد صاحب الرسالة دي — جرّب ترد عليها تاني واكتب .del.');
    }

    // participant بيتبعت للرسايل اللي مش بتاعتنا بس؛ للرسايل بتاعتنا واتساب
    // بيعتمد على fromMe لوحده
    const key = { remoteJid: g.jid, id: info.stanzaId, fromMe };
    if (!fromMe) key.participant = quotedFrom;

    try {
      await sock.sendMessage(g.jid, { delete: key });
    } catch (err) {
      reply(`مش قادر أمسحها: ${err.message}`);
    }
  },
};
