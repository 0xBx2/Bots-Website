'use strict';

/**
 * .unmute — يرجع شخص مكسوم (نفس نطاق .mute).
 * المطوّر بيرجّعه على المنصة كلها، وأي حد تاني بيرجّعه على جلسته بس.
 */

const { targetOf, memberTag, accountJids, bareJid } = require('../lib/group');
const { isDeveloperNumber } = require('../lib/owner-guard');
const mute = require('../lib/mute');

const USAGE = 'رد على رسالة الشخص واكتب .unmute، أو اعمله منشن: .unmute @رقم';

function checkTarget(sock, msg, args) {
  const raw = targetOf(msg, args);
  if (!raw) return '';
  if (raw.endsWith('@g.us')) return '';
  const mine = accountJids(sock).map((jid) => bareJid(jid));
  if (mine.includes(bareJid(raw))) return '';
  return bareJid(raw);
}

module.exports = {
  name: 'unmute',
  aliases: ['فك_الكتم', 'unmuteperson'],
  category: 'أساسي',
  description: 'يرجّع شخص كان مكسوم',
  detail:
    'رد على رسالة الشخص المكسوم واكتب .unmute. المطوّر بيفك الكتم من على كل الأرقام، ' +
    'وأي حد تاني بيفكه على جلسته هو بس. مفيش رد على أي شخص مكسوم لحد ما يتفك.',
  usage: '.unmute (رد على رسالة الشخص)',
  examples: ['.unmute'],
  async run(ctx) {
    const { sock, msg, args, reply, session } = ctx;
    const jid = checkTarget(sock, msg, args);
    if (!jid) {
      reply(USAGE);
      return;
    }
    const forms = await mute.formsFor(sock, jid);
    const tag = await memberTag(sock, [], jid, msg && msg.pushName);

    if (isDeveloperNumber(ctx)) {
      const removed = mute.unmuteGlobal(forms);
      reply(
        removed
          ? `فكيت الكتم عن ${tag.text} على المنصة كلها.`
          : `${tag.text} مش مكسوم على المنصة.`
      );
      return;
    }

    const sid = session && session.id;
    if (!sid) {
      reply('مش عارف أحدد الجلسة، جرّب تاني.');
      return;
    }
    const removed = mute.unmuteIn(sid, forms);
    reply(
      removed ? `فكيت الكتم عن ${tag.text} عندك.` : `${tag.text} مش مكسوم عندك.`
    );
  },
};
