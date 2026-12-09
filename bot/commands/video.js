'use strict';

const { downloadVideo } = require('../lib/ytdlp');
const { startWait } = require('../lib/wait');
const { isHostAllowed } = require('../lib/hosts');

module.exports = {
  name: 'video',
  // نفس الفكرة بأسماء المواقع اللي الناس بتحفظها
  aliases: ['فيديو', 'تحميل', 'tiktok', 'fb', 'ig', 'twitter'],
  category: 'معلومات',
  description: 'ينزّل فيديو من لينك (يوتيوب، تيك توك، فيسبوك، إنستجرام، تويتر)',
  detail:
    'ابعت لينك الفيديو بعد الأمر. التنزيل بيحصل على السيرفر بأداة yt-dlp زي .play بالظبط — ' +
    'مفيش أي API خارجي. الصيغة بتيجي MP4 جاهزة من غير دمج فمش محتاج ffmpeg، ' +
    'وحد أقصى ١٥ ميجا و٣٠ دقيقة للفيديو الواحد. لو مش MP4 بيتبعت كملف.',
  usage: '.video (اللينك)',
  examples: ['.video https://youtu.be/xxxxxxx', '.tiktok https://vm.tiktok.com/xxxxxxx'],
  quota: 'downloads',
  async run({ sock, msg, args, reply }) {
    const url = String((args && args[0]) || '').trim();
    if (!/^https?:\/\//i.test(url)) {
      return reply('ابعت لينك الفيديو بعد الأمر، مثال: .video https://youtu.be/xxxxxxx');
    }
    if (!isHostAllowed(url)) {
      return reply('اللينك ده مش من المواقع المدعومة: يوتيوب، تيك توك، فيسبوك، إنستجرام، تويتر.');
    }
    // ⏳ على رسالة المستخدم بدل نص الانتظار — بيتحوّل ✅ لما الملف يتبعت، وبيتشال لو فشلنا
    const wait = await startWait(sock, msg);
    try {
      const jid = msg.key.remoteJid;
      const res = await downloadVideo(url);
      if (!res.ok) return reply(res.error);
      const caption = String(res.caption || '').slice(0, 900);
      try {
        if (res.ext === 'mp4') {
          await sock.sendMessage(jid, { video: res.buffer, mimetype: 'video/mp4', caption }, { quoted: msg });
        } else {
          // صيغة مش MP4: بنبعتها كملف عشان تفتح على أي جهاز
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
