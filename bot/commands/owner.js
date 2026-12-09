'use strict';

// ═══ بيانات المطوّر ═══
// رقم الواتساب بيتقرا من BOT_OWNER في .env، فتقدر تغيّره من غير ما تلمس الكود.
// لينك القناة: الكود اللي تحت هو اللي في آخر اللينك — غيّره لو غيّرت قناتك.
const GITHUB = '0xBx2';
const CHANNEL = '0029Vb9pzeUJP20z0qtxvU1a';

const FOOTER = 'Dev By Haydra';
const WIDTH = 26; // نفس عرض فواصل المنيو
const LABEL_COL = 10; // عمود الأسماء، عشان اللينكات تطلع كلها على نفس الخط

/** سطر: اسم على الشمال ولينك على اليمين */
function row(label, value) {
  return `  ${String(label).padEnd(LABEL_COL)}${value}`.trimEnd();
}

module.exports = {
  name: 'owner',
  aliases: ['المطور', 'مطور'],
  category: 'المطوّر',
  description: 'بيانات مطوّر البوت',
  detail:
    'بيرجّع كارت المطوّر: جيتهاب، القناة، ورقم الواتساب اللي في BOT_OWNER. ' +
    'اللينكات كلها إنجليزي وبخط ثابت عشان تطلع مستوية زي المنيو.',
  usage: '.owner',
  examples: ['.owner', '.المطور'],
  async run({ reply }) {
    const owner = process.env.BOT_OWNER || '201042120848';
    const edge = '─'.repeat(WIDTH);
    const title = '  HAYDRA · DEVELOPER';

    const lines = [
      `┌${edge}┐`,
      `│${title}${' '.repeat(Math.max(0, WIDTH - title.length))}│`,
      `└${edge}┘`,
      '',
      row('GitHub', `https://github.com/${GITHUB}`),
      row('Channel', 'https://whatsapp.com/channel/'),
      row('', CHANNEL),
      row('WhatsApp', `https://wa.me/${owner}`),
      '',
      edge,
      `  ${FOOTER}`,
    ];

    // ``` بتخلّي واتساب يعرضه بخط ثابت، فالأعمدة تفضل مستوية
    reply(['```', ...lines, '```'].join('\n'));
  },
};
