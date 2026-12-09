'use strict';

/** .trivia — سؤال معلومات بأربع اختيارات */

const games = require('../lib/games');

const QUESTIONS = [
  { q: 'إيه أطول نهر في العالم؟', options: ['النيل', 'الأمازون', 'المسيسيبي', 'اليانغتسي'], answer: 1 },
  { q: 'كام عدد كواكب المجموعة الشمسية؟', options: ['7', '8', '9', '10'], answer: 2 },
  { q: 'مين كتب رواية «الحرافيش»؟', options: ['نجيب محفوظ', 'توفيق الحكيم', 'يوسف إدريس', 'طه حسين'], answer: 1 },
  { q: 'إيه أكبر محيط في العالم؟', options: ['الأطلسي', 'الهندي', 'الهادي', 'المتجمد'], answer: 3 },
  { q: 'في أي سنة وصل الإنسان للقمر أول مرة؟', options: ['1965', '1969', '1972', '1959'], answer: 2 },
  { q: 'إيه عاصمة اليابان؟', options: ['أوساكا', 'كيوتو', 'طوكيو', 'سيول'], answer: 3 },
];

module.exports = {
  name: 'trivia',
  aliases: ['معلومات_عامة'],
  category: 'ترفيه',
  description: 'سؤال معلومات بأربع اختيارات',
  detail: 'اكتب .trivia لبدء سؤال، وبعدها .trivia ورقم الإجابة (١-٤).',
  usage: '.trivia [رقم الإجابة]',
  examples: ['.trivia', '.trivia 2'],
  async run({ msg, reply, args }) {
    const jid = msg.key.remoteJid;
    const pick = parseInt(String((args && args[0]) || ''), 10);

    if (!pick) {
      const item = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
      games.set(jid, 'trivia', { item });
      reply(`${item.q}\n\n${item.options.map((o, i) => `${i + 1}. ${o}`).join('\n')}\n\nجاوب: .trivia 2`);
      return;
    }

    const state = games.get(jid, 'trivia');
    if (!state) {
      reply('مفيش سؤال شغال — اكتب .trivia لبدء سؤال.');
      return;
    }
    games.drop(jid);
    if (pick === state.item.answer) {
      reply('إجابة صح ✅');
      return;
    }
    reply(`غلط ❌ الإجابة الصح: ${state.item.options[state.item.answer - 1]}`);
  },
};
