'use strict';

/**
 * .soundtik — صوت من لينك تيك توك.
 *
 * بيعيد استخدام نفس أداة التنزيل اللي .play و.mp4 بيستخدموها: yt-dlp محلي على
 * السيرفر، مفيش أي API خارجي ولا سيرفر وسيط. الفرق إنه بينزّل الصوت بس،
 * ويحوّله mp3 بـ ffmpeg اللي جوه المشروع، وبيبعت الصوت مش فيديو.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const { findEngine } = require('../lib/ytdlp');
const { startWait } = require('../lib/wait');
const { isHostAllowed, DOWNLOAD_HOSTS } = require('../lib/hosts');
const sound = require('../lib/soundsticker');

const MAX_AUDIO = 16 * 1024 * 1024; // حد واتساب للصوت
const MAX_SECONDS = 30 * 60; // تيك توك نفسه بحد ١٠ دقايق — السقف ده للأمان
const PROBE_TIMEOUT = 45 * 1000;
const DOWNLOAD_TIMEOUT = 150 * 1000;
const COMMON = ['--no-playlist', '--no-warnings', '--no-progress', '--no-cache-dir', '--socket-timeout', '20', '--retries', '2'];

// تيك توك بس: الدومين أو أي subdomain منه (vt.tiktok.com وvm.tiktok.com)
// المقارنة على الـ hostname نفسه، مش على نص اللينك
// قايمة المواقع المسموحة هي نفس قايمة التنزيل عشان اللينكات اللي كانت شغالة
// (يوتيوب وساوند كلاود) تفضل شغالة — اللي اتقفل هو أي لينك تاني أو أي IP داخلي.

/** تشغيل الأداة وانتظار النتيجة */
function run(bin, args, timeout) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      return resolve({ code: -1, stdout: '', stderr: String(err.message) });
    }
    let stdout = '';
    let stderr = '';
    let done = false;
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        /* مات خلاص */
      }
    }, timeout);
    timer.unref?.();

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      // آخر جزء بس — رسائل yt-dlp طويلة
      stderr = (stderr + chunk.toString()).slice(-600);
    });
    child.on('error', (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: err.message });
    });
    child.on('close', (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

/** العنوان والمدة من غير تنزيل */
async function probe(bin, url) {
  const res = await run(bin, [...COMMON, '-s', '--print', '%(.{title,duration})j', url], PROBE_TIMEOUT);
  const line = res.stdout
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .pop();
  if (!line) return null;
  try {
    const meta = JSON.parse(line);
    return {
      title: String(meta.title || 'تيك توك').trim(),
      duration: Number(meta.duration || 0),
    };
  } catch {
    return null;
  }
}

/** بينضّف مجلد مؤقت — التنزيل كله بيحصل جوه مجلد بيتشال بعد الاستخدام */
function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* اتمسح خلاص */
  }
}

/**
 * ينزّل الصوت ويحوّله mp3 ويرجّعه في الذاكرة.
 * بيرجع { ok: true, buffer } أو { ok: false, tooBig? }.
 */
async function fetchAudio(bin, url) {
  const dir = path.join(os.tmpdir(), `haydra-soundtik-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    return { ok: false };
  }

  const args = [
    ...COMMON,
    '-f',
    'bestaudio/best',
    '--max-filesize',
    String(MAX_AUDIO),
    // استخراج الصوت وتحويله mp3 (ffmpeg هو اللي بيحوّل)
    '-x',
    '--audio-format',
    'mp3',
    '--audio-quality',
    '5',
    '-o',
    path.join(dir, 'audio.%(ext)s'),
    url,
  ];
  // ffmpeg اللي جوه المشروع — بنحدده صريح عشان ما نعتمدش على PATH السيرفر
  const ff = typeof sound.ffmpeg === 'function' ? sound.ffmpeg() : '';
  if (ff && ff !== 'ffmpeg') args.push('--ffmpeg-location', ff);

  await run(bin, args, DOWNLOAD_TIMEOUT);

  let file = '';
  try {
    file = fs
      .readdirSync(dir)
      .map((name) => path.join(dir, name))
      .find((p) => p.toLowerCase().endsWith('.mp3')) || '';
  } catch {
    file = '';
  }

  try {
    if (!file) return { ok: false };
    const buffer = fs.readFileSync(file);
    if (!buffer.length) return { ok: false };
    if (buffer.length > MAX_AUDIO) return { ok: false, tooBig: true };
    return { ok: true, buffer };
  } catch {
    return { ok: false };
  } finally {
    cleanup(dir);
  }
}

/** اسم الملف من العنوان — mp3 عشان يتبعت صوت مش مستند */
function safeName(title) {
  const base = String(title || 'tiktok')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return `${base || 'tiktok'}.mp3`;
}

module.exports = {
  name: 'soundtik',
  aliases: ['صوت_تيك_توك', 'tikaudio'],
  category: 'معلومات',
  description: 'بينزّل صوت فيديو تيك توك ويبعته mp3',
  detail:
    'حط لينك تيك توك بعد الأمر، والبوت بينزّل الصوت بس ويحوّله mp3 ويبعته صوت (مش فيديو ومش مستند). ' +
    'التنزيل بيحصل على السيرفر بأداة yt-dlp نفسها اللي .play و.mp4 بيستخدموها — مفيش أي API خارجي. ' +
    'حد أقصى ١٦ ميجا للصوت.',
  usage: '.soundtik <لينك تيك توك>',
  examples: ['.soundtik https://vt.tiktok.com/ZSxxxxx/', '.soundtik https://www.tiktok.com/@user/video/123'],
  quota: 'downloads',
  async run({ sock, msg, args, reply }) {
    const link = String((args || []).join(' ')).trim();
    if (!link) {
      reply('ابعت لينك تيك توك بعد الأمر.\nمثال: .soundtik https://vt.tiktok.com/ZSxxxxx/');
      return;
    }
    if (!isHostAllowed(link, DOWNLOAD_HOSTS)) {
      reply('اللينك ده مش من المواقع المدعومة. الأمر بياخد تيك توك أو يوتيوب أو ساوند كلاود.');
      return;
    }

    const bin = findEngine();
    if (!bin) {
      reply('أداة التنزيل لسه مش متسطّبة على السيرفر — شغّل .play مرة واحدة وهي بتتنزّل لوحدها، وبعدها ارجع للأمر ده.');
      return;
    }

    // ⏳ على رسالة المستخدم بدل نص الانتظار — بيتحوّل ✅ لما الملف يتبعت، وبيتشال لو فشلنا
    const wait = await startWait(sock, msg);
    try {
      const info = await probe(bin, link);
      if (!info) {
        reply('مش قادر أقرا اللينك ده — اتأكد إنه شغال ومش خاص.');
        return;
      }
      if (info.duration > MAX_SECONDS) {
        reply('الفيديو ده أطول من ٣٠ دقيقة — مش هينفع أبعته.');
        return;
      }

      const audio = await fetchAudio(bin, link);
      if (!audio.ok) {
        reply(
          audio.tooBig
            ? 'الصوت أكبر من ١٦ ميجا — واتساب مش هيقبله.'
            : 'مش قادر أنزّل الصوت من اللينك ده. جرّب لينك تاني.'
        );
        return;
      }

      try {
        await sock.sendMessage(
          msg.key.remoteJid,
          {
            audio: audio.buffer,
            mimetype: 'audio/mpeg',
            fileName: safeName(info.title),
            ptt: false,
          },
          { quoted: msg }
        );
      await wait.ok();
      } catch (err) {
        reply(`نزّلت الصوت بس مش قادر أبعته: ${err.message}`);
      }
    } finally {
      await wait.cancel();
    }
  },
};
