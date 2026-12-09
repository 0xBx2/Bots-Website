'use strict';

/**
 * .tictactoe — إكس-أو ضد البوت.
 * .tictactoe يبدأ لعبة، وبعدها .tictactoe ٥ بتحط في المربع رقم ٥.
 */

const games = require('../lib/games');

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function boardText(board) {
  const cell = (i) => board[i] || String(i + 1);
  return [
    `${cell(0)} | ${cell(1)} | ${cell(2)}`,
    '---------',
    `${cell(3)} | ${cell(4)} | ${cell(5)}`,
    '---------',
    `${cell(6)} | ${cell(7)} | ${cell(8)}`,
  ].join('\n');
}

function winner(board) {
  for (const [a, b, c] of LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return board.every(Boolean) ? 'draw' : null;
}

/** البوت بيلعب: يكسب لو يقدر، بعدين يسدّ، بعدين ياخد النص */
function botMove(board) {
  const empty = board.map((v, i) => (v ? null : i)).filter((v) => v !== null);
  for (const mark of ['O', 'X']) {
    for (const i of empty) {
      const copy = board.slice();
      copy[i] = mark;
      if (winner(copy) === mark) return i;
    }
  }
  if (!board[4]) return 4;
  return empty[0];
}

module.exports = {
  name: 'tictactoe',
  aliases: ['xo', 'ttt', 'إكس_أو'],
  category: 'ترفيه',
  description: 'لعبة إكس-أو ضد البوت',
  detail: 'اكتب .tictactoe لبدء لعبة، وبعدها .tictactoe ورقم المربع (١-٩) للحركة. البوت بيلعب O.',
  usage: '.tictactoe [رقم المربع]',
  examples: ['.tictactoe', '.tictactoe 5'],
  async run({ msg, reply, args }) {
    const jid = msg.key.remoteJid;
    const move = parseInt(String((args && args[0]) || ''), 10);

    if (!move || move < 1 || move > 9) {
      games.set(jid, 'ttt', Array(9).fill(''));
      reply(`لعبة جديدة — انت X وأنا O.\n${boardText(Array(9).fill(''))}\nحركتك: .tictactoe 5`);
      return;
    }

    let board = games.get(jid, 'ttt');
    if (!board) {
      reply('مفيش لعبة شغالة — اكتب .tictactoe لبدء لعبة.');
      return;
    }
    const index = move - 1;
    if (board[index]) {
      reply('المربع ده مش فاضي، اختار غيره.');
      return;
    }
    board[index] = 'X';
    let result = winner(board);
    if (!result) {
      const botIndex = botMove(board);
      if (botIndex !== undefined) board[botIndex] = 'O';
      result = winner(board);
    }
    if (result === 'X') {
      games.drop(jid);
      reply(`فزت! 🎉\n${boardText(board)}`);
      return;
    }
    if (result === 'O') {
      games.drop(jid);
      reply(`كسبتك 😎\n${boardText(board)}`);
      return;
    }
    if (result === 'draw') {
      games.drop(jid);
      reply(`تعادل 🤝\n${boardText(board)}`);
      return;
    }
    games.set(jid, 'ttt', board);
    reply(boardText(board));
  },
};
