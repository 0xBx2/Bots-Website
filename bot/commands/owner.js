'use strict';

const fs = require('fs');
const { getOwnerVideo } = require('../lib/ownerVideo');
const forward = require('../lib/forward');
const config = require('../config');

// ═══ بيانات المطوّر ═══
// البيانات دي في bot/config.js: الرقم (أو BOT_OWNER في .env)، القناة، ولينك الفيديو
// (أو OWNER_VIDEO_URL في .env). لو الفيديو مش موجود أو مش شغال،
// الكارت بيتبعت لوحده من غير أي رسالة خطأ.
// الأمر بيبعت رسالة واحدة: الفيديو وكابسنه الكارت. لو مفيش فيديو، الكارت لوحده.
const GITHUB = config.developer.github;
const CHANNEL = config.developer.channelJid;

const FOOTER = config.brand.footer;
const CAPTION_LIMIT = 1024; // حد واتساب للكابشن
const WIDTH = 26; // نفس عرض فواصل المنيو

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
  const owner = process.env.BOT_OWNER || config.developer.whatsapp;
  const edge = '─'.repeat(WIDTH);
  const title = `  ${config.brand.upper} · DEVELOPER`;

  // الإطار في بلوك كود عشان يفضل بخط ثابت ومستوي.
  // اللينكات بره البلوك: واتساب مش بيعمل لينكات جوّه بلوك الكود خالص،
  // وسطر لوحده بالنص العادي بيتحوّل لينك قابل للضغط وواتساب بيلفّه بنفسه.
  const head = [
    '```',
    `┌${edge}┐`,
    `│${title}${' '.repeat(Math.max(0, WIDTH - title.length))}│`,
    `└${edge}┘`,
    '```',
  ];

  const links = [
    '',
    'Channel',
    `https://whatsapp.com/channel/${CHANNEL}`,
    '',
    'WhatsApp',
    `https://wa.me/${owner}`,
  ];

  const foot = ['', '```', edge, `  ${FOOTER}`, '```'];

  return [...head, ...links, ...foot].join('\n');
}

/**
 * بيبعت الفيديو وكابسنه الكارت — رسالة واحدة.
 * بيرجّع true لو الفيديو اتبعت فعلًا، وfalse لو لأ (ساعتها الأمر بيبعت الكارت لوحده).
 */
async function sendVideo({ sock, msg, caption }) {
  const url = String(process.env.OWNER_VIDEO_URL || config.developer.videoUrl || '').trim();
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
