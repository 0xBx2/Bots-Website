'use strict';

/**
 * .afk — لو حد منشنك أو رد عليك، البوت يقول إنك مش موجود.
 * بيتحفظ في إعدادات الجلسة (data/prefs.json).
 */

const prefs = require('../lib/prefs');
const { bareJid } = require('../lib/group');

module.exports = {
  name: 'afk',
  aliases: ['مش_موجود'],
  category: 'أساسي',
  description: 'يقول للناس إنك مش موجود',
  detail:
    'اكتب .afk وسبب لو حبيت. أي حد يمنشنك أو يرد عليك البوت هيرد عليه إنك مش موجود. ' +
    'أول رسالة تكتبها بترجّعك: .afk off أو أي رسالة منك بتلغيها.',
  usage: '.afk [السبب] / .afk off',
  examples: ['.afk في الشغل', '.afk off'],
  async run({ sock, msg, reply, args, session }) {
    const sub = String((args || []).join(' ')).trim();
    const sid = session && session.id;
    if (!sid) {
      reply('مش عارف أحدد الجلسة، جرّب تاني.');
      return;
    }
    const now = prefs.get(sid);
    // الغياب بيتسجل على الشخص نفسه عشان يشتغل في أي جروب
    const me = bareJid(msg.key.participant || msg.key.remoteJid);
    if (!me) {
      reply('مش عارف أحددك، جرّب تاني.');
      return;
    }

    if (sub.toLowerCase() === 'off' || sub === 'إلغاء') {
      const afk = { ...(now.afk || {}) };
      delete afk[me];
      prefs.patch(sid, { afk });
      reply('رجعت — شلت حالة الغياب.');
      return;
    }

    // السبب بيتبعت مع كل منشن، فبنسيبه قصير — الطويل بيتقصّر بدل ما يتبعت كله
    const reason = String(sub || 'مش موجود دلوقتي').slice(0, 120);
    const afk = { ...(now.afk || {}), [me]: reason };
    prefs.patch(sid, { afk });
    reply(`تمام — أي حد يمنشنك هقولّه: ${afk[me]}`);
  },
};
