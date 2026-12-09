'use strict';

const fs = require('fs');
const path = require('path');
const prefs = require('../lib/prefs');

// صورة المنيو: بوستر اللوجو — لو الملف مش موجود بنبعت النص بس زي الأول بالظبط
const CARD_FILE = path.join(__dirname, '..', '..', 'assets', 'launch-poster.png');
const MAX_CAPTION = 1024; // حد الكابشن في واتساب

function readCard() {
  try {
    const buffer = fs.readFileSync(CARD_FILE);
    return buffer.length > 0 ? buffer : null;
  } catch {
    return null;
  }
}

// أسماء الأقسام بالإنجليزي — الأقسام نفسها بتتقرا من ملفات الأوامر،
// فأي قسم جديد بيظهر باسمه زي ما هو بدل ما يختفي.
const CATEGORIES = {
  'أساسي': 'BASIC',
  'معلومات': 'INFO',
  'المطوّر': 'DEVELOPER',
  'إدارة الجروبات': 'GROUP ADMIN',
  'أدوات': 'TOOLS',
  'ترفيه': 'FUN',
};

// ترتيب الأقسام في القائمة
const ORDER = ['أساسي', 'معلومات', 'المطوّر', 'إدارة الجروبات', 'أدوات', 'ترفيه'];

// وصف إنجليزي قصير لكل أمر. الأمر اللي مش هنا بيظهر باسمه لوحده،
// ولو وصفه في ملفه إنجليزي أصلاً بياخده منه.
const ABOUT = {
  resend: 'Resend a sound sticker as-is',
  setgpp: 'Set group photo',
  staff: 'Group admins',
  topmembers: 'Most active members',
  afk: 'Away message',
  clear: 'Clear bot cache',
  q: 'Quote card',
  anticall: 'Reject calls',
  pmblocker: 'Block DMs',
  setwm: 'Set watermark',
  mediafire: 'MediaFire download',
  github: 'GitHub info',
  prefix: 'Change prefix',
  disable: 'Turn a command off',
  enable: 'Turn a command on',
  backup: 'Backup data files',
  setpp: 'Set bot photo',
  block: 'Block a number',
  unblock: 'Unblock a number',
  vv2: 'Open view-once',
  attp: 'Text to sticker',
  tovn: 'Audio to voice note',
  voicechanger: 'Change voice pitch',
  groupstatus: 'Post to status',
  joke: 'Random joke',
  fact: 'Random fact',
  truth: 'Truth question',
  dare: 'Dare',
  tictactoe: 'Tic-tac-toe',
  hangman: 'Hangman',
  trivia: 'Trivia question',
  wasted: 'WASTED card',
  stupid: 'STUPID card',
  simp: 'SIMP card',
  menu: 'All commands',
  ping: 'Speed and uptime',
  viewonce: 'View-once saving',
  groups: 'Joined groups',
  info: 'About the bot',
  'ربط': 'Link your number',
  play: 'Download a song',
  server: 'Server status',
  stat: 'Bot statistics',
  video: 'Download a video',
  mp4: 'Video by name',
  soundtik: 'TikTok audio only',
  mp3: 'Song by name',
  owner: 'Developer contact',
  autostatus: 'Auto status view',
  savestatus: 'Save status media',
  take: 'Rewrite sticker pack',
  antilink: 'Block links',
  antitag: 'Block mass tags',
  ban: 'Ban a member',
  tagnotadmin: 'Mentions: admins only',
  anticontact: 'Block contacts',
  antidelete: 'Restore deleted',
  filter: 'Banned words',
  mute: 'Silence the bot',
  settings: 'Group settings',
  warn: 'Warnings and kicks',
  add: 'Add member',
  ava: 'Member photo',
  close: 'Admins only',
  couple: 'Random pair',
  del: 'Delete message',
  demote: 'Remove admin',
  groupinfo: 'Group details',
  hidetag: 'Silent mention',
  kick: 'Remove member',
  link: 'Invite link',
  open: 'Everyone can send',
  promote: 'Make admin',
  revokelink: 'New invite link',
  setdesc: 'Change description',
  setname: 'Change group name',
  tagall: 'Mention everyone',
  me: 'Your card',
  profile: 'Member card',
  sticker: 'Image to sticker',
  soundsticker: 'Sticker with sound',
  videosticker: 'Video to sticker',
  crop: 'Square sticker crop',
  blur: 'Blurred sticker',
  text: 'Text on image',
  toimg: 'Sticker to image',
  wame: 'WhatsApp link',
};

const FOOTER = 'Dev By Haydra';
const WIDTH = 26; // عرض سطور الفواصل
const NAME_COL = 14; // عمود أسماء الأوامر، عشان الأوصاف تطلع كلها على نفس الخط

/** سطر فاصل بعنوان القسم */
function heading(title) {
  const label = ` ${title} `;
  return `──${label}${'─'.repeat(Math.max(0, WIDTH - 2 - label.length))}`;
}

/** وصف الأمر: من الجدول، أو من ملف الأمر لو إنجليزي، وإلا فاضي */
function aboutOf(cmd) {
  if (ABOUT[cmd.name]) return ABOUT[cmd.name];
  const description = String(cmd.description || '').trim();
  return /^[\x20-\x7e]+$/.test(description) ? description : '';
}

/** بيجمع الأوامر المحمّلة بالأقسام، من غير تكرار */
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
    .map(([category, list]) => [category, list.sort((a, b) => a.name.localeCompare(b.name))]);
}

module.exports = {
  name: 'menu',
  aliases: ['قائمة', 'الأوامر', 'help', 'مساعدة'],
  category: 'أساسي',
  description: 'يعرض كل الأوامر مقسّمة بأقسامها',
  detail:
    'القائمة بتتبني من ملفات bot/commands وقت التشغيل، فأي أمر جديد بتضيفه بيظهر فيها لوحده. ' +
    'الأوامر والأوصاف إنجليزي وبخط ثابت عشان الأعمدة تطلع مستوية على أي موبايل.',
  usage: '.menu',
  examples: ['.menu', '.help'],
  async run({ reply, commands, prefix, session }) {
    const off = session && session.id ? prefs.get(session.id).disabled : [];
    const groups = byCategory(commands);
    const total = groups.reduce((n, [, list]) => n + list.length, 0);
    const edge = '─'.repeat(WIDTH);

    const title = '  HAYDRA · COMMAND MENU';
    const lines = [
      `┌${edge}┐`,
      `│${title}${' '.repeat(Math.max(0, WIDTH - title.length))}│`,
      `└${edge}┘`,
      '',
      `  Prefix    ${prefix}`,
      `  Commands  ${total}`,
    ];

    for (const [category, list] of groups) {
      lines.push('');
      lines.push(heading(CATEGORIES[category] || String(category).toUpperCase()));
      for (const cmd of list) {
        const name = `${prefix}${cmd.name}`;
        const about = aboutOf(cmd) + (off.includes(cmd.name) ? ' (off)' : '');
        lines.push(` ${name.padEnd(NAME_COL)}${about}`.trimEnd());
      }
    }

    lines.push('');
    lines.push(edge);
    lines.push(`  ${FOOTER}`);

    // ``` بتخلّي واتساب يعرضه بخط ثابت، فالأعمدة تفضل مستوية
    const text = ['```', ...lines, '```'].join('\n');
    const card = readCard();

    // مفيش صورة؟ النص لوحده زي ما كان بالظبط
    if (!card) return reply(text);

    // النص بيدخل كابشن؟ رسالة واحدة: الصورة + النص
    if (text.length <= MAX_CAPTION) return reply(text, { image: card });

    // النص أطول من حد الكابشن في واتساب: الصورة بكابشن قصير، وبعدها النص كما هو
    await reply(`${total} أمر في ${groups.length} أقسام — القائمة تحت.`, { image: card });
    return reply(text);
  },
};
