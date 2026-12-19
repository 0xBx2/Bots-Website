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
    `التهدئة: حالة كل ${Math.round(status.VIEW_GAP_MS / 1000)} ثانية، وأقصى ${status.VIEW_PER_HOUR} في الساعة.`,
    'الأمر: .autostatus on | off',
  ].join('\n');
}

module.exports = {
  name: 'autostatus',
  aliases: ['الحالات', 'ستوري', 'status'],
  category: 'المطوّر',
  description: 'يشوف حالات واتساب لوحده (لصاحب الرقم بس)',
  detail:
    'لما تكون مفتوحة، أي حالة جديدة توصل للرقم بتتشاف تلقائيًا. مفيش رياكشن على الحالات. ' +
    'الإعداد بيتحفظ في data/autostatus.json وبيفضل بعد أي restart، والافتراضي مقفول. ' +
    'فيه تهدئة بين كل حالة والتانية عشان ما نضربش واتساب بطلبات كتير.',
  usage: '.autostatus [on|off]',
  examples: ['.autostatus', '.autostatus on', '.autostatus off'],
  async run(ctx) {
    const { args, reply } = ctx;
    if (!requireDeveloper(ctx, reply)) return;

    const first = String(args[0] || '').toLowerCase();

    if (!first) return reply(report());

    if (ON.includes(first)) {
      status.update({ enabled: true });
      return reply('تمام — من دلوقتي هشوف الحالات اللي توصل لوحدي.\n' + report());
    }
    if (OFF.includes(first)) {
      status.update({ enabled: false });
      return reply('تمام — مش هشوف الحالات لوحدي من دلوقتي.');
    }
    return reply('اكتب: .autostatus on أو off.\n' + report());
  },
};
