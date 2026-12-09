'use strict';

/** .anticall — يرفض أي مكالمة جاية على الرقم */

const prefs = require('../lib/prefs');

module.exports = {
  name: 'anticall',
  aliases: ['منع_المكالمات'],
  category: 'أساسي',
  description: 'يرفض المكالمات الجاية',
  detail: 'لما يتفتح، أي مكالمة جاية على الرقم البوت يرفضها على طول ويبعت رسالة للمتصل.',
  usage: '.anticall on / .anticall off',
  examples: ['.anticall on'],
  async run({ sock, msg, reply, args, session }) {
    const action = String((args && args[0]) || '').toLowerCase();
    const sid = session && session.id;
    const now = prefs.get(sid);
    if (!action) {
      reply(`رفض المكالمات: ${now.anticall ? 'مفتوح ✅' : 'مقفول ❌'}\nللفتح: .anticall on\nللقفل: .anticall off`);
      return;
    }
    if (action !== 'on' && action !== 'off') {
      reply('اكتب .anticall on أو .anticall off');
      return;
    }
    prefs.patch(sid, { anticall: action === 'on' });
    reply(action === 'on' ? 'تمام — أي مكالمة جاية هترفضها.' : 'قفلت رفض المكالمات.');
  },
};
