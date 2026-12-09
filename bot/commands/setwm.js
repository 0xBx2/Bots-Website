'use strict';

/** .setwm — العلامة المائية اللي بتظهر في كروت الاقتباس */

const prefs = require('../lib/prefs');

module.exports = {
  name: 'setwm',
  aliases: ['العلامة'],
  category: 'أدوات',
  description: 'يغيّر العلامة المائية في الكروت',
  detail: 'اكتب .setwm والنص، أو .setwm reset عشان ترجع «حَيدرة». العلامة بتظهر في كروت .q.',
  usage: '.setwm النص / .setwm reset',
  examples: ['.setwm @0xBx2', '.setwm reset'],
  async run({ sock, msg, reply, args, session }) {
    const text = String((args || []).join(' ')).trim();
    const sid = session && session.id;
    if (!text) {
      reply(`العلامة الحالية: ${prefs.get(sid).watermark}`);
      return;
    }
    const value = text.toLowerCase() === 'reset' ? 'حَيدرة' : text.slice(0, 40);
    prefs.patch(sid, { watermark: value });
    reply(`العلامة بقت: ${value}`);
  },
};
