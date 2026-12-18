'use strict';

const status = require('../lib/status');
const { requireDeveloper } = require('../lib/owner-guard');

const ON = ['on', 'تشغيل', 'فتح'];
const OFF = ['off', 'قفل', 'إيقاف', 'ايقاف'];

function report() {
  const cfg = status.config();
  const mb = (bytes) => Math.round(bytes / (1024 * 1024));
  return [
    'حفظ ميديا الحالات',
    `الحفظ: ${cfg.saveOn ? 'مفتوح ✅' : 'مقفول ⛔'}`,
    `المكان: data/status/`,
    `السقف: ${status.MAX_FILES} ملف و ${mb(status.MAX_DIR_BYTES)} ميجا، والملف الواحد ${mb(status.MAX_FILE_BYTES)} ميجا.`,
    'بيحفظ بس الحالات اللي البوت شافها (يعني لازم .autostatus مفتوح).',
    'وكمان بيبعتلك نسخة في شاتك (رسالة لنفسك) مع مين نشرها والساعة.',
  ].join('\n');
}

module.exports = {
  name: 'savestatus',
  aliases: ['حفظ_الحالات', 'savehstatus'],
  category: 'المطوّر',
  description: 'يحفظ ميديا الحالات اللي البوت شافها في data/status (لصاحب الرقم بس)',
  detail:
    'لما يكون مفتوح، أي صورة أو فيديو أو صوت في حالة البوت شافها بيتحفظ على السيرفر في data/status/. ' +
    'الملفات الأقدم بتتمسح لوحدها لما العدد أو الحجم يعدّي السقف عشان الديسك ما يتملاش. ' +
    'وكمان بيبعتلك نسخة من كل حالة محفوظة في شاتك انت (رسالة لنفسك) مع مين نشرها والساعة، ' +
    'ولو الإرسال فشل الملف بيفضل محفوظ على السيرفر. ' +
    'الإعداد بيتحفظ في data/autostatus.json، والافتراضي مقفول.',
  usage: '.savestatus [on|off]',
  examples: ['.savestatus', '.savestatus on', '.savestatus off'],
  async run(ctx) {
    const { args, reply } = ctx;
    if (!requireDeveloper(ctx, reply)) return;

    const action = String(args[0] || '').toLowerCase();
    if (!action) return reply(report());
    if (ON.includes(action)) {
      status.update({ saveOn: true });
      return reply('تمام — هحفظ ميديا الحالات اللي هشوفها في data/status، وهبعتلك نسخة منها هنا.');
    }
    if (OFF.includes(action)) {
      status.update({ saveOn: false });
      return reply('تمام — مش هحفظ ميديا الحالات.');
    }
    return reply('اكتب: .savestatus on أو .savestatus off.\n' + report());
  },
};
