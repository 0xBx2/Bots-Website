'use strict';

module.exports = {
  name: 'menu',
  aliases: ['قائمة', 'الأوامر', 'help', 'مساعدة'],
  category: 'أساسي',
  description: 'يعرض قائمة الأوامر',
  detail: 'القائمة بتتبني من ملفات bot/commands وقت التشغيل، فأي أمر جديد بتضيفه بيظهر فيها من غير ما تعدّل حاجة.',
  usage: '.menu',
  examples: ['.menu', '.help'],
  async run({ reply, commands, prefix }) {
    const lines = [...commands.values()]
      .filter((c, i, arr) => arr.findIndex((x) => x.name === c.name) === i)
      .map((c) => `• ${prefix}${c.name} — ${c.description}`);
    reply(['*قائمة أوامر حَيدرة*', '', ...lines].join('\n'));
  },
};
