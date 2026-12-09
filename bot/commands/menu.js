'use strict';

// ترتيب الأقسام: الأساسي الأول، بعده المعلومات، بعده المطوّر، وأي قسم جديد
// بيتحط في الآخر بالترتيب الأبجدي — فالقائمة بتفضل ثابتة مهما ضفت أوامر.
const ORDER = ['أساسي', 'معلومات', 'المطوّر'];
const FOOTER = 'Dev By Haydra';
// علامة اتجاه من غير عرض — بتثبّت شكل الأسطر اللي فيها أوامر
const LRM = '\u200e';

/** "معلومات" → "م ع ل و م ا ت" — نفس شكل عنوان القسم في منيو البوتات التانية */
function spaced(title) {
  return String(title).split('').join(' ');
}

/** بيجمع الأوامر المحمّلة بالأقسام، من غير تكرار، وكل قسم مرتب بالاسم */
function byCategory(commands) {
  const seen = new Set();
  const groups = new Map();
  for (const cmd of commands.values()) {
    if (!cmd || !cmd.name || seen.has(cmd.name)) continue;
    seen.add(cmd.name);
    const category = cmd.category || 'أساسي';
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(cmd);
  }
  const rank = (category) => {
    const i = ORDER.indexOf(category);
    return i === -1 ? ORDER.length : i;
  };
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], 'ar'))
    .map(([category, list]) => [category, list.sort((a, b) => a.name.localeCompare(b.name, 'ar'))]);
}

/** شكل السطر حسب موقعه في القسم: أول سطر ┌ وآخر سطر └ واللي بينهم │ */
function mark(index, total) {
  if (total === 1) return '◦';
  if (index === 0) return '┌';
  if (index === total - 1) return '└';
  return '│';
}

module.exports = {
  name: 'menu',
  aliases: ['قائمة', 'الأوامر', 'help', 'مساعدة'],
  category: 'أساسي',
  description: 'يعرض كل الأوامر مقسّمة بأقسامها',
  detail:
    'القائمة بتتبني من ملفات bot/commands وقت التشغيل، فأي أمر جديد بتضيفه بيظهر فيها لوحده. ' +
    'كل قسم عنوانه مفصول بحروف، وتحته أوامره بالبادئة ووصف قصير لكل أمر.',
  usage: '.menu',
  examples: ['.menu', '.help'],
  async run({ reply, commands, prefix }) {
    const groups = byCategory(commands);
    const total = groups.reduce((n, [, list]) => n + list.length, 0);

    const lines = ['乂  *حَيدرة* — قائمة الأوامر', '', `◦  البادئة: ${prefix}`, `◦  عدد الأوامر: ${total}`];
    for (const [category, list] of groups) {
      lines.push('', `乂  *${spaced(category)}*`, '');
      list.forEach((cmd, i) => {
        const name = `${prefix}${cmd.name}`;
        const about = cmd.description || 'بدون وصف';
        // اسم الأمر في سطر، ووصفه في السطر اللي بعده مساوي للعلامة —
        // كده الوصف الطويل بيلف تحت نفسه مش تحت أول السطر
        // LRM في أول السطر: بيخلّي عمود الأقواس على الشمال ثابت،
        // والوصف العربي بيلف تحت نفسه بدل ما يقفز للناحية التانية
        if (list.length === 1) {
          lines.push(`${LRM}◦  ${name}`);
          lines.push(`${LRM}   ${about}`);
          return;
        }
        const edge = mark(i, list.length);
        lines.push(`${LRM}${edge}  ◦  ${name}`);
        lines.push(`${LRM}${edge === '└' ? ' ' : '│'}     ${about}`);
      });
    }
    lines.push('', FOOTER);

    reply(lines.join('\n'));
  },
};
