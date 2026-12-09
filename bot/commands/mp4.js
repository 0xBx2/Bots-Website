'use strict';

/**
 * .mp4 — فيديو بالاسم أو باللينك.
 * بيعيد استخدام نفس مسار .video بالظبط (lib/ytdlp.js) — مفيش أي أداة أو API جديد،
 * الفرق إنه لو مفيش لينك بيدوّر في يوتيوب بالاسم ويحمّل أول نتيجة.
 */

const { downloadVideo } = require('../lib/ytdlp');
const { startWait } = require('../lib/wait');
const { isHostAllowed } = require('../lib/hosts');

module.exports = {
  name: 'mp4',
  aliases: ['فيديو_mp4'],
  category: 'معلومات',
  description: 'ينزّل فيديو بالاسم أو باللينك',
  detail:
    'اكتب اسم الفيديو أو اللينك. لو اسم، البوت بيدوّر في يوتيوب ويحمّل أول نتيجة — بنفس أداة yt-dlp ' +
    'اللي .video بيستخدمها، مفيش أي API خارجي. حد أقصى ١٥ ميجا و٣٠ دقيقة.',
  usage: '.mp4 الاسم أو اللينك',
  examples: ['.mp4 funny cats', '.mp4 https://youtu.be/xxxxxxx'],
  quota: 'downloads',
  async run({ sock, msg, args, reply }) {
    const query = String((args || []).join(' ')).trim();
    if (!query) {
      reply('اكتب اسم الفيديو أو اللينك: .mp4 funny cats');
      return;
    }
    // لو كتب لينك: لازم يكون من موقع مدعوم (مش أي عنوان داخلي)
    if (/^https?:\/\//i.test(query) && !isHostAllowed(query)) {
      reply('اللينك ده مش من المواقع المدعومة: يوتيوب، تيك توك، فيسبوك، إنستجرام، تويتر.');
      return;
    }
    // ⏳ على رسالة المستخدم بدل نص الانتظار — بيتحوّل ✅ لما الملف يتبعت، وبيتشال لو فشلنا
    const wait = await startWait(sock, msg);
    try {
      const target = /^https?:\/\//i.test(query) ? query : `ytsearch1:${query}`;
      const res = await downloadVideo(target);
      if (!res.ok) {
        reply(res.error);
        return;
      }
      const caption = String(res.caption || '').slice(0, 900);
      const jid = msg.key.remoteJid;
      try {
        if (res.ext === 'mp4') {
          await sock.sendMessage(jid, { video: res.buffer, mimetype: 'video/mp4', caption }, { quoted: msg });
        } else {
          await sock.sendMessage(
            jid,
            { document: res.buffer, mimetype: `video/${res.ext}`, fileName: res.fileName, caption },
            { quoted: msg }
          );
        }
      await wait.ok();
      } catch (err) {
        reply(`مش قادر أبعت الفيديو: ${err.message}`);
      }
    } finally {
      await wait.cancel();
    }
  },
};
