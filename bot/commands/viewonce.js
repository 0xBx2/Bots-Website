'use strict';

const { isViewOnceOn, setViewOnce } = require('../../lib/view-once');

module.exports = {
  name: 'viewonce',
  aliases: ['vo'],
  category: 'أساسي',
  description: 'حفظ رسايل «مشاهدة مرة واحدة» للرقم ده (افتراضي: مفتوح)',
  detail:
    'كل رقم بيفتحها أو يقفلها لوحده، والإعداد بيتحفظ في مجلد الجلسة فبيفضل زي ما هو بعد أي إعادة تشغيل. ' +
    'الأمر بيتقبل من شات «الرسائل لنفسي» بس. لو الحفظ مفتوح، أي صورة أو فيديو أو صوت «مشاهدة مرة واحدة» ' +
    'بيتنزّل ويتحفظ على السيرفر ويتبعت لك هنا بنفس نوعه.',
  usage: '.viewonce [on|off]',
  examples: ['.viewonce', '.viewonce off', '.viewonce on'],
  async run({ args, reply, dir, fromSelf }) {
    // التبديل من صاحب الحساب بس، ومش بنرد على حد تاني (ما نعلّمش الغرباء الأوامر)
    if (!fromSelf || !dir) return;

    const action = String(args[0] || '').toLowerCase();
    if (!action) {
      reply(`حفظ رسايل «مشاهدة مرة واحدة»: ${isViewOnceOn(dir) ? 'مفتوح ✅' : 'مقفول ⛔'}`);
      return;
    }
    if (['on', 'تشغيل', 'فتح'].includes(action)) {
      setViewOnce(dir, true);
      reply('تمام — من دلوقتي هحفظ رسايل «مشاهدة مرة واحدة» وأبعتها لك هنا.');
      return;
    }
    if (['off', 'قفل', 'إيقاف', 'ايقاف'].includes(action)) {
      setViewOnce(dir, false);
      reply('تمام — مش هحفظ رسايل «مشاهدة مرة واحدة» من دلوقتي.');
      return;
    }
    reply('اكتب: .viewonce on أو .viewonce off — أو .viewonce لوحدها تشوف الحالة.');
  },
};
