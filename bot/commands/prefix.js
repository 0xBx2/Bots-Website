'use strict';

/** .prefix — يغيّر بادئة الأوامر للجلسة دي */

const prefs = require('../lib/prefs');

module.exports = {
  name: 'prefix',
  aliases: ['البادئة'],
  category: 'أساسي',
  description: 'يغيّر بادئة الأوامر',
  detail: 'اكتب .prefix ورمز واحد أو اتنين بعده، أو .prefix reset للرجوع للافتراضي (.).',
  usage: '.prefix رمز / .prefix reset',
  examples: ['.prefix !', '.prefix reset'],
  async run({ reply, args, session, prefix }) {
    const sid = session && session.id;
    const value = String((args && args[0]) || '').trim();
    if (!value) {
      reply(`البادئة الحالية: ${prefix}\nللتغيير: .prefix ! أو .prefix reset`);
      return;
    }
    if (value.toLowerCase() === 'reset') {
      prefs.patch(sid, { prefix: null });
      reply('رجعت البادئة الافتراضية.');
      return;
    }
    if (value.length > 2) {
      reply('البادئة رمز أو اتنين بالكتير.');
      return;
    }
    prefs.patch(sid, { prefix: value });
    reply(`تمام — الأوامر بقت بتبدأ بـ ${value}`);
  },
};
