'use strict';

const fs = require('fs');
const { getOwnerVideo } = require('../lib/ownerVideo');
const forward = require('../lib/forward');

// ═══ بيانات المطوّر ═══
// رقم الواتساب بيتقرا من BOT_OWNER في .env، فتقدر تغيّره من غير ما تلمس الكود.
// لينك القناة: الكود اللي تحت هو اللي في آخر اللينك — غيّره لو غيّرت قناتك.
// فيديو الكارت: حط لينكه في OWNER_VIDEO_URL في .env — لو مش موجود أو مش شغال،
// الكارت بيتبعت لوحده من غير أي رسالة خطأ.
// الأمر بيبعت رسالة واحدة: الفيديو وكابسنه الكارت. لو مفيش فيديو، الكارت لوحده.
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
    const text = card();

    // رسالة واحدة بس: الفيديو وكابسنه الكارت. لو الفيديو مش متاح، أو الكارت
    // أطول من حد الكابشن بتاع واتساب، بنبعت الكارت لوحده — برضه رسالة واحدة.
    const withVideo = await sendVideo({ sock, msg, caption: text });
    if (!withVideo) await reply(text);
  },
};

/** الكارت كامل — هو نفسه اللي بيتبعت، وهو نفسه اللي بيتحط كابشن على الفيديو */
function card() {
  const owner = process.env.BOT_OWNER || '201203682703';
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
  return ['```', ...lines, '```'].join('\n');
}

/**
 * بيبعت الفيديو وكابسنه الكارت — رسالة واحدة.
 * بيرجّع true لو الفيديو اتبعت فعلًا، وfalse لو لأ (ساعتها الأمر بيبعت الكارت لوحده).
 */
async function sendVideo({ sock, msg, caption }) {
  const url = String(process.env.OWNER_VIDEO_URL || '').trim();
  const jid = msg && msg.key ? msg.key.remoteJid : '';
  const text = String(caption || '');
  // الكابشن في واتساب ١٠٢٤ حرف بالكتير — أطول من كده الفيديو مش هيتقبل
  if (!url || !jid || !sock || !sock.sendMessage) return false;
  if (!text || text.length > CAPTION_LIMIT) return false;

  let video;
  try {
    video = await getOwnerVideo(url);
  } catch {
    return false;
  }
  if (!video || !video.ok) return false;

  try {
    const media = video.buffer || fs.readFileSync(video.file);
    // سياق القناة على الفيديو، وإلا الشارة مش بتطلع
    const content = forward.mediaContext({ video: media, mimetype: 'video/mp4', caption: text }, sock);
    await sock.sendMessage(jid, content, { quoted: msg });
    return true;
  } catch {
    return false;
  } finally {
    if (video.cleanup) video.cleanup();
  }
}
