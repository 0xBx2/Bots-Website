'use strict';

module.exports = {
  name: 'menu',
  aliases: ['قائمة', 'الأوامر', 'help', 'مساعدة'],
  description: 'يعرض قائمة الأوامر',
  async run({ reply, commands, prefix }) {
    const lines = [...commands.values()]
      .filter((c, i, arr) => arr.findIndex((x) => x.name === c.name) === i)
      .map((c) => `• ${prefix}${c.name} — ${c.description}`);
    reply(['*قائمة أوامر حَيدرة*', '', ...lines].join('\n'));
  },
};
