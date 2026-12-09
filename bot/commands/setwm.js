'use strict';

/** .setwm — العلامة المائية اللي بتظهر في كروت الاقتباس */

const prefs = require('../lib/prefs');
const { requireOwner } = require('../lib/owner-guard');

// كلمات بتشيل العلامة خالص — الراسم بيتخطاها لو فاضية
const OFF = ['off', 'none', 'قفل', 'ايقاف', 'إيقاف'];

module.exports = {
  name: 'setwm',
  aliases: ['العلامة'],
  category: 'أدوات',
  description: 'يغيّر العلامة المائية في الكروت',
  detail:
    'اكتب .setwm والنص، أو .setwm off (أو none) عشان تشيل العلامة خالص، أو .setwm reset عشان ترجع للافتراضي (من غير علامة). ' +
    'العلامة بتظهر في كروت .q وفي استيكر النص .attp.',
  usage: '.setwm النص / .setwm off / .setwm reset',
  examples: ['.setwm @0xBx2', '.setwm off', '.setwm reset'],
  async run({ sock, msg, reply, args, session, fromSelf }) {
    // العلامة بتتغيّر لصاحب الرقم بس — أي حد تاني ياخد رد عام
    if (!requireOwner({ fromSelf }, reply)) return;
    const text = String((args || []).join(' ')).trim();
    const sid = session && session.id;
    const current = prefs.get(sid).watermark;

    if (!text) {
      reply(
        current
          ? `العلامة الحالية: ${current}\nللقفل: .setwm off`
          : 'العلامة مقفولة — مفيش علامة على الكروت.\nللتشغيل تاني: .setwm النص أو .setwm reset'
      );
      return;
    }

    const lower = text.toLowerCase();
    if (OFF.includes(lower)) {
      prefs.patch(sid, { watermark: '' });
      reply('تمام — قفلت العلامة، مش هتظهر تاني في الكروت ولا استيكر النص.');
      return;
    }

    // reset بيرجّع الافتراضي — والافتراضي دلوقتي إن مفيش علامة
    if (lower === 'reset') {
      prefs.patch(sid, { watermark: '' });
      reply('رجّعت العلامة للافتراضي — مفيش علامة.');
      return;
    }

    const value = text.slice(0, 40);
    prefs.patch(sid, { watermark: value });
    reply(`العلامة بقت: ${value}`);
  },
};
