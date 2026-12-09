'use strict';

const fs = require('fs');
const { getOwnerVideo } = require('../lib/ownerVideo');

// ═══ بيانات المطوّر ═══
// رقم الواتساب بيتقرا من BOT_OWNER في .env، فتقدر تغيّره من غير ما تلمس الكود.
// لينك القناة: الكود اللي تحت هو اللي في آخر اللينك — غيّره لو غيّرت قناتك.
// فيديو الكارت: حط لينكه في OWNER_VIDEO_URL في .env — لو مش موجود أو مش شغال،
// الكارت بيتبعت لوحده من غير أي رسالة خطأ.
// كابشن الفيديو: OWNER_VIDEO_CAPTION لو عايز كلامك، وإلا الستايل اللي تحت.
const GITHUB = '0xBx2';
const CHANNEL = '0029Vb9pzeUJP20z0qtxvU1a';

const FOOTER = 'Dev By Haydra';
const CAPTION_LIMIT = 1024; // حد واتساب للكابشن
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
  async run({ sock, msg, reply }) {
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
    await reply(['```', ...lines, '```'].join('\n'));

    // الفيديو بعد الكارت. أي مشكلة هنا بتعدّي بصمت: الكارت كفاية.
    await sendVideo({ sock, msg });
  },
};

/** كابشن الفيديو: نفس ستايل الكارت ومختصر عشان بيقعد تحت الفيديو */
function videoCaption() {
  const custom = String(process.env.OWNER_VIDEO_CAPTION || '').trim();
  if (custom) return custom.slice(0, CAPTION_LIMIT);

  const edge = '─'.repeat(WIDTH);
  const title = '  HAYDRA · DEVELOPER';
  return [
    '```',
    `┌${edge}┐`,
    `│${title}${' '.repeat(Math.max(0, WIDTH - title.length))}│`,
    `└${edge}┘`,
    '',
    '  Bot by Haydra',
    row('GitHub', `github.com/${GITHUB}`),
    '',
    edge,
    `  ${FOOTER}`,
    '```',
  ].join('\n');
}

/** بيبعت فيديو الكارت لو OWNER_VIDEO_URL متظبّط وشغال */
async function sendVideo({ sock, msg }) {
  const url = String(process.env.OWNER_VIDEO_URL || '').trim();
  const jid = msg && msg.key ? msg.key.remoteJid : '';
  if (!url || !jid || !sock || !sock.sendMessage) return;

  let video;
  try {
    video = await getOwnerVideo(url);
  } catch {
    return;
  }
  if (!video || !video.ok) return;

  try {
    const media = video.buffer || fs.readFileSync(video.file);
    await sock.sendMessage(jid, { video: media, mimetype: 'video/mp4', caption: videoCaption() }, { quoted: msg });
  } catch {
    /* الفيديو مش عايز يتبعت — مفيش داعي نزعّل حد */
  } finally {
    if (video.cleanup) video.cleanup();
  }
}
