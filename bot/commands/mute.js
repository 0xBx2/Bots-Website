'use strict';

/**
 * .mute — كتم شخص من استخدام البوت (رد على رسالته أو منشن أو رقم).
 *
 * نطاقين:
 *   - المطوّر: الرقم بيتكتم على كل الأرقام المربوطة في المنصة.
 *   - أي يوزر تاني: بيتكتم على جلسته هو بس.
 *
 * المكسوم البوت بيتجاهله خالص — مفيش أي رد، ومش بنقوله إنه مكسوم.
 * عكسه .unmute.
 */

const { targetOf, memberTag, accountJids, bareJid } = require('../lib/group');
const { isDeveloperNumber } = require('../lib/owner-guard');
const mute = require('../lib/mute');

/** بيتأكد إن الهدف شخص حقيقي ومش البوت نفسه، وبيرجّع الـjid أو '' */
function checkTarget(sock, msg, args) {
  const raw = targetOf(msg, args);
  if (!raw) return '';
  if (raw.endsWith('@g.us')) return '';
  const mine = accountJids(sock).map((jid) => bareJid(jid));
  if (mine.includes(bareJid(raw))) return '';
  return bareJid(raw);
}

const USAGE = 'رد على رسالة الشخص واكتب .mute، أو اعمله منشن: .mute @رقم';

module.exports = {
  name: 'mute',
  aliases: ['كتم_الشخص', 'muteperson'],
  category: 'أساسي',
  description: 'يكتم شخص من استخدام البوت',
  detail:
    'رد على رسالة أي حد واكتب .mute — الشخص ده البوت هيتجاهله خالص (مفيش أي رد). ' +
    'لو صاحب البوت (المطوّر) هو اللي كاتبه، الكتم بيبقى على كل الأرقام المربوطة في المنصة؛ ' +
    'وأي حد تاني بيكتم على جلسته هو بس. عكس الأمر .unmute، والكتم بيفضل بعد أي restart.',
  usage: '.mute (رد على رسالة الشخص)',
  examples: ['.mute'],
  async run(ctx) {
    const { sock, msg, args, reply, session } = ctx;
    const jid = checkTarget(sock, msg, args);
    if (!jid) {
      reply(USAGE);
      return;
    }
    const forms = await mute.formsFor(sock, jid);
    if (!forms.length) {
      reply(USAGE);
      return;
    }
    const tag = await memberTag(sock, [], jid, msg && msg.pushName);

    if (isDeveloperNumber(ctx)) {
      const added = mute.muteGlobal(forms);
      reply(
        added
          ? `اتكتم ${tag.text} على كل الأرقام المربوطة في المنصة.\nهيرجع بـ .unmute`
          : `${tag.text} مكسوم على المنصة بالفعل.\nهيرجع بـ .unmute`
      );
      return;
    }

    const sid = session && session.id;
    if (!sid) {
      reply('مش عارف أحدد الجلسة، جرّب تاني.');
      return;
    }
    const added = mute.muteIn(sid, forms);
    reply(
      added
        ? `اتكتم ${tag.text} على البوت بتاعك انت بس.\nهيرجع بـ .unmute`
        : `${tag.text} مكسوم عندك بالفعل.\nهيرجع بـ .unmute`
    );
  },
};
