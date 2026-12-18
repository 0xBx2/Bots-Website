'use strict';

const status = require('../lib/status');
const { requireDeveloper } = require('../lib/owner-guard');

const ON = ['on', 'تشغيل', 'فتح'];
const OFF = ['off', 'قفل', 'إيقاف', 'ايقاف'];

function line(name, value) {
  return `${name}: ${value}`;
}

function report() {
  const cfg = status.config();
  return [
    'حالات واتساب (ستوري)',
    line('المشاهدة', cfg.enabled ? 'مفتوحة ✅' : 'مقفولة ⛔'),
    line('الرياكشن', cfg.reactOn ? 'مفتوح ✅' : 'مقفول ⛔'),
    `التهدئة: حالة كل ${Math.round(status.VIEW_GAP_MS / 1000)} ثانية، وأقصى ${status.VIEW_PER_HOUR} في الساعة.`,
    'الأمر: .autostatus on | off | react on | react off',
  ].join('\n');
}

module.exports = {
  name: 'autostatus',
  aliases: ['الحالات', 'ستوري', 'status'],
  category: 'المطوّر',
  description: 'يشوف حالات واتساب لوحده (لصاحب الرقم بس)',
  detail:
    'لما تكون مفتوحة، أي حالة جديدة توصل للرقم بتتشاف تلقائيًا، ولو الرياكشن مفتوح ' +
    'بيتحط رياكشن عليها. الإعداد بيتحفظ في data/autostatus.json وبيفضل بعد أي restart، ' +
    'والافتراضي مقفول. فيه تهدئة بين كل حالة والتانية عشان ما نضربش واتساب بطلبات كتير.',
  usage: '.autostatus [on|off|react on|react off]',
  examples: ['.autostatus', '.autostatus on', '.autostatus react on', '.autostatus off'],
  async run(ctx) {
    const { args, reply } = ctx;
    if (!requireDeveloper(ctx, reply)) return;

    const first = String(args[0] || '').toLowerCase();
    const second = String(args[1] || '').toLowerCase();

    if (!first) return reply(report());

    // .autostatus react on/off
    if (first === 'react' || first === 'رياكشن') {
      if (!second) {
        return reply(`${status.config().reactOn ? 'رياكشن الحالات مفتوح ✅' : 'رياكشن الحالات مقفول ⛔'}\nاكتب: .autostatus react on أو off`);
      }
      if (ON.includes(second)) {
        status.update({ reactOn: true });
        return reply('تمام — هحط رياكشن على الحالات اللي هشوفها.');
      }
      if (OFF.includes(second)) {
        status.update({ reactOn: false });
        return reply('تمام — مش هحط رياكشن على الحالات.');
      }
      return reply('اكتب: .autostatus react on أو .autostatus react off');
    }

    if (ON.includes(first)) {
      status.update({ enabled: true });
      return reply('تمام — من دلوقتي هشوف الحالات اللي توصل لوحدي.\n' + report());
    }
    if (OFF.includes(first)) {
      status.update({ enabled: false });
      return reply('تمام — مش هشوف الحالات لوحدي من دلوقتي.');
    }
    return reply('اكتب: .autostatus on أو off، أو .autostatus react on/off.\n' + report());
  },
};
