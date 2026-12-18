'use strict';

const config = require('../config');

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
  'زواج': 'Random pair',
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

const FOOTER = config.brand.footer;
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
  description: 'يعرض الأقسام، وأوامر كل قسم لوحده',
  detail:
    'القائمة بتتبني من ملفات bot/commands وقت التشغيل، فأي أمر جديد بتضيفه بيظهر فيها لوحده. ' +
    'اكتب .menu لوحدها تشوف الأقسام وأرقامها، و.menu ورقم القسم أو اسمه تشوف أوامر القسم ده. ' +
    'الأوامر والأوصاف إنجليزي وبخط ثابت عشان الأعمدة تطلع مستوية على أي موبايل.',
  usage: '.menu / .menu رقم أو اسم القسم',
  examples: ['.menu', '.menu 2', '.menu INFO'],
  async run({ reply, commands, prefix, session, args }) {
    const off = session && session.id ? prefs.get(session.id).disabled : [];
    const groups = byCategory(commands);
    const total = groups.reduce((n, [, list]) => n + list.length, 0);
    const edge = '\u2500'.repeat(WIDTH);
    const wanted = String((args || []).join(' ')).trim();
    const card = readCard();

    // اسم قسم أو رقمه: بنبعت أوامر القسم ده بس
    if (wanted) {
      const found = findSection(groups, wanted);
      if (!found) return reply(sectionsText(groups, prefix, total));
      return reply(sectionText(found, { off, prefix, edge }));
    }

    // من غير اسم: البوستر + كابشن فيه الأقسام وأرقامها
    const caption = sectionsText(groups, prefix, total);
    if (card && caption.length <= MAX_CAPTION) return reply(caption, { image: card });
    return reply(caption);
  },
};

/** القسم المطلوب: رقمه في القايمة، أو اسمه العربي، أو الاسم الإنجليزي */
function findSection(groups, wanted) {
  const text = String(wanted || '').trim();
  if (!text) return null;
  const index = Number(text);
  if (Number.isInteger(index) && index >= 1 && index <= groups.length) {
    return { index, category: groups[index - 1][0], list: groups[index - 1][1] };
  }
  const lower = text.toLowerCase();
  for (let i = 0; i < groups.length; i += 1) {
    const category = groups[i][0];
    const en = String(CATEGORIES[category] || category).toLowerCase();
    if (category === text || en === lower || en.split(' ')[0] === lower) {
      return { index: i + 1, category, list: groups[i][1] };
    }
  }
  return null;
}

/** كابشن الصورة: الأقسام وأرقامها بس — بنفس خط القايمة القديم (بلوك ``` ) */
function sectionsText(groups, prefix, total) {
  const lines = [`  ${config.brand.upper} \u00b7 COMMAND MENU`, '', `  Prefix    ${prefix}`, `  Commands  ${total}`, ''];
  groups.forEach(([category, list], i) => {
    const name = String(CATEGORIES[category] || category).toUpperCase();
    lines.push(`  ${`${i + 1}. ${name}`.padEnd(18)}(${list.length})`);
  });
  lines.push('');
  lines.push(`  \u0627\u0643\u062a\u0628 ${prefix}menu 1 \u0623\u0648 ${prefix}menu BASIC \u0644\u0639\u0631\u0636 \u0623\u0648\u0627\u0645\u0631 \u0627\u0644\u0642\u0633\u0645.`);
  return ['```', ...lines, '```'].join('\n');
}

/** رسالة قسم واحد بنفس شكل القايمة القديم بالظبط */
function sectionText(section, { off, prefix, edge }) {
  const title = String(CATEGORIES[section.category] || section.category).toUpperCase();
  const head = `  ${config.brand.upper} \u00b7 ${title}`;
  const lines = [
    `\u250c${edge}\u2510`,
    `\u2502${head}${' '.repeat(Math.max(0, WIDTH - head.length))}\u2502`,
    `\u2514${edge}\u2518`,
    '',
    `  Prefix    ${prefix}`,
    `  Commands  ${section.list.length}`,
    '',
    heading(title),
  ];
  for (const cmd of section.list) {
    const name = `${prefix}${cmd.name}`;
    const about = aboutOf(cmd) + (off.includes(cmd.name) ? ' (off)' : '');
    lines.push(` ${name.padEnd(NAME_COL)}${about}`.trimEnd());
  }
  lines.push('');
  lines.push(edge);
  lines.push(`  ${FOOTER}`);
  return ['```', ...lines, '```'].join('\n');
}
