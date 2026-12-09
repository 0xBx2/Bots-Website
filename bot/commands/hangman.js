'use strict';

/** .hangman — لعبة الكلمة المخفية بكلمات عربية */

const games = require('../lib/games');

const WORDS = ['مدرسة', 'برتقال', 'كمبيوتر', 'مفتاح', 'شمس', 'قهوة', 'كتاب', 'مدينة', 'بحر', 'قمر', 'سيارة', 'هاتف'];

const MAX_MISSES = 6;

function view(state) {
  const letters = state.word.split('').map((ch) => (state.guessed.includes(ch) || ch === ' ' ? ch : '_'));
  return `${letters.join(' ')}\n\nالحروف اللي جربتها: ${state.guessed.join(' ') || '—'}\nالغلطات: ${state.misses}/${MAX_MISSES}`;
}

module.exports = {
  name: 'hangman',
  aliases: ['المشنقة'],
  category: 'ترفيه',
  description: 'لعبة الكلمة المخفية',
  detail: 'اكتب .hangman لبدء لعبة، وبعدها .hangman وحرف واحد للتخمين. ٦ غلطات وتخسر.',
  usage: '.hangman [حرف]',
  examples: ['.hangman', '.hangman م'],
  async run({ msg, reply, args }) {
    const jid = msg.key.remoteJid;
    const guess = String((args && args[0]) || '').trim();

    if (!guess) {
      const word = WORDS[Math.floor(Math.random() * WORDS.length)];
      const state = { word, guessed: [], misses: 0 };
      games.set(jid, 'hangman', state);
      reply(`لعبة جديدة — كلمة من ${word.length} حروف.\n${view(state)}\nخمّن: .hangman م`);
      return;
    }

    const state = games.get(jid, 'hangman');
    if (!state) {
      reply('مفيش لعبة شغالة — اكتب .hangman لبدء لعبة.');
      return;
    }
    const letter = guess[0];
    if (state.guessed.includes(letter)) {
      reply('جربت الحرف ده قبل كده.');
      return;
    }
    state.guessed.push(letter);
    if (!state.word.includes(letter)) state.misses += 1;

    const solved = state.word.split('').every((ch) => state.guessed.includes(ch));
    if (solved) {
      games.drop(jid);
      reply(`كسبت! الكلمة كانت: ${state.word} 🎉`);
      return;
    }
    if (state.misses >= MAX_MISSES) {
      games.drop(jid);
      reply(`خسرت 😅 الكلمة كانت: ${state.word}`);
      return;
    }
    games.set(jid, 'hangman', state);
    reply(view(state));
  },
};
