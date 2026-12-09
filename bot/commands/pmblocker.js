'use strict';

/** .pmblocker — يمنع الخاص: أي حد يبعت للرقم في الخاص بياخد رد واحد وخلاص */

const prefs = require('../lib/prefs');

module.exports = {
  name: 'pmblocker',
  aliases: ['منع_الخاص'],
  category: 'أساسي',
  description: 'يمنع الرسايل في الخاص',
  detail: 'لما يتفتح، أي حد يبعت للرقم في الخاص بياخد رسالة إن الكلام في الجروبات بس، والبوت مش بيرد عليه تاني.',
  usage: '.pmblocker on / .pmblocker off',
  examples: ['.pmblocker on'],
  async run({ sock, msg, reply, args, session }) {
    const action = String((args && args[0]) || '').toLowerCase();
    const sid = session && session.id;
    const now = prefs.get(sid);
    if (!action) {
      reply(`منع الخاص: ${now.pmblocker ? 'مفتوح ✅' : 'مقفول ❌'}\nللفتح: .pmblocker on\nللقفل: .pmblocker off`);
      return;
    }
    if (action !== 'on' && action !== 'off') {
      reply('اكتب .pmblocker on أو .pmblocker off');
      return;
    }
    prefs.patch(sid, { pmblocker: action === 'on' });
    reply(action === 'on' ? 'تمام — الخاص مقفول.' : 'فتحت الخاص تاني.');
  },
};
