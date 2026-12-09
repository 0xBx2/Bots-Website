'use strict';

/**
 * غلاف صغير حوالين yt-dlp للفيديوهات.
 *
 * نفس الأداة اللي .play بيستخدمها على السيرفر — مفيش أي API خارجي ولا سيرفر وسيط.
 * بنطلب صيغة MP4 واحدة جاهزة (صوت وصورة مع بعض) عشان ما نحتاجش ffmpeg خالص،
 * وبنحدد أقصى حجم وأقصى مدة قبل التنزيل عشان ما نزعلش واتساب.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const { spawn, spawnSync } = require('child_process');

const ENGINE_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux';
const MAX_BYTES = 15 * 1024 * 1024; // حد واتساب للفيديو
const MAX_SECONDS = 30 * 60;
const PROBE_TIMEOUT = 45 * 1000;
const DOWNLOAD_TIMEOUT = 180 * 1000;
const COMMON = [
  '--no-playlist',
  '--no-warnings',
  '--no-progress',
  '--no-cache-dir',
  '--socket-timeout',
  '20',
  '--retries',
  '2',
];

/** مجلد data اللي فيه قاعدة البيانات — بيفضل بعد أي رفع جديد للملفات. */
function dataDir() {
  const dbFile = process.env.DB_FILE || path.join(__dirname, '..', '..', 'data', 'haydra.db');
  return path.dirname(path.resolve(dbFile));
}

function enginePath() {
  return path.join(dataDir(), 'bin', 'yt-dlp');
}

function usable(file) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size < 1024 * 1024) return false;
    try {
      fs.accessSync(file, fs.constants.X_OK);
    } catch {
      // موجود بس مش قابل للتنفيذ (رفع من ويندوز مثلًا) — بنصلّحه
      fs.chmodSync(file, 0o755);
    }
    return true;
  } catch {
    return false;
  }
}

/** الأداة موجودة فين؟ نفس المسارات اللي .play بيدوّر بيها. */
function findEngine() {
  const custom = process.env.YTDLP_PATH;
  if (custom && usable(custom)) return custom;
  const installed = enginePath();
  if (usable(installed)) return installed;
  const local = path.join(__dirname, '..', '..', 'bin', 'yt-dlp');
  if (usable(local)) return local;
  const probe = spawnSync('yt-dlp', ['--version'], { timeout: 8000, stdio: 'ignore' });
  if (probe.status === 0) return 'yt-dlp';
  return null;
}

/** تنزيل الأداة مرة واحدة لو مش موجودة — بيرجع المسار أو null. */
function installEngine() {
  const dest = enginePath();
  const tmp = dest + '.part';
  return new Promise((resolve) => {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const get = (url, redirects) => {
      if (redirects > 5) return finish(null);
      https
        .get(url, { headers: { 'user-agent': 'haydra-bot' } }, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            res.resume();
            return get(res.headers.location, redirects + 1);
          }
          if (res.statusCode !== 200) {
            res.resume();
            return finish(null);
          }
          const out = fs.createWriteStream(tmp);
          res.pipe(out);
          out.on('finish', () =>
            out.close(() => {
              try {
                fs.chmodSync(tmp, 0o755);
                fs.renameSync(tmp, dest);
                // نتأكد إن اللي نزّلناه فعلًا بيشتغل قبل ما نعتمده — ملف ناقص
                // أو صفحة خطأ محفوظة كملف ما تبقاش هي الأداة
                const probe = spawnSync(dest, ['--version'], { timeout: 10000, stdio: 'ignore' });
                if (!probe || probe.status !== 0) {
                  try {
                    fs.unlinkSync(dest);
                  } catch {
                    /* مش موجود */
                  }
                  return finish(null);
                }
                return finish(dest);
              } catch {
                return finish(null);
              }
            })
          );
          out.on('error', () => finish(null));
        })
        .on('error', () => finish(null));
    };
    const finish = (value) => {
      if (!value) {
        try {
          fs.unlinkSync(tmp);
        } catch {
          /* مش موجود */
        }
      }
      resolve(value);
    };
    get(ENGINE_URL, 0);
  });
}

/** تشغيل yt-dlp وانتظار النتيجة */
function run(bin, args, timeout) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      return resolve({ code: -1, stdout: '', stderr: err.message });
    }
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        /* مات خلاص */
      }
    }, timeout);
    child.stdout.on('data', (c) => {
      stdout += c.toString();
    });
    child.stderr.on('data', (c) => {
      stderr += c.toString();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

/** معلومات الفيديو قبل التنزيل: العنوان والمدة */
async function probe(bin, url) {
  const res = await run(bin, [...COMMON, '-J', url], PROBE_TIMEOUT);
  if (res.code !== 0) return { ok: false, error: 'مش قادر أقرا اللينك ده. اتأكد إنه شغال ومش خاص.' };
  let info;
  try {
    info = JSON.parse(res.stdout);
  } catch {
    return { ok: false, error: 'رد غير متوقع من أداة التنزيل.' };
  }
  // اللينك فيه صورة ولا صوت بس؟ (ساوند كلاود مثلًا بيدّي vcodec = none)
  // لو الأداة مش عارفة نوع الكوديك (null) بنعدّيه، بنرفض بس اللي متأكدين إنه صوت.
  const formats = Array.isArray(info.formats) ? info.formats : [];
  const noVideo = (f) => f && String(f.vcodec || '').toLowerCase() === 'none';
  const hasVideo = formats.length ? !formats.every(noVideo) : !noVideo(info);

  return {
    ok: true,
    title: String(info.title || '').trim(),
    duration: Number(info.duration || 0),
    ext: String(info.ext || 'mp4'),
    hasVideo,
  };
}

/**
 * ينزّل الفيديو ويرجّعه في الذاكرة.
 * بيرجع { ok: true, buffer, mimetype, fileName, caption } أو { ok: false, error }.
 */
async function downloadVideo(url) {
  const bin = findEngine() || (await installEngine());
  if (!bin) return { ok: false, error: 'أداة التنزيل مش موجودة ومش قادر أنزّلها دلوقتي، جرّب بعد شوية.' };

  const info = await probe(bin, url);
  if (!info.ok) return info;
  if (info.duration > MAX_SECONDS) return { ok: false, error: 'الفيديو أطول من ٣٠ دقيقة — مش هينفع يتبعت على واتساب.' };
  if (!info.hasVideo) return { ok: false, error: 'اللينك ده صوت من غير فيديو — لو عايز الصوت استخدم .play' };

  const tmp = path.join(os.tmpdir(), `haydra-video-${Date.now()}`);
  const args = [
    ...COMMON,
    // صيغة واحدة جاهزة: mp4 لو موجود، وإلا أحسن حاجة متاحة (من غير دمج)
    '-f',
    'b[ext=mp4]/b',
    '--max-filesize',
    String(MAX_BYTES),
    '-o',
    tmp + '.%(ext)s',
    url,
  ];
  const res = await run(bin, args, DOWNLOAD_TIMEOUT);

  let file = '';
  try {
    file = fs
      .readdirSync(os.tmpdir())
      .filter((name) => name.startsWith(path.basename(tmp) + '.'))
      .map((name) => path.join(os.tmpdir(), name))
      .sort()[0] || '';
  } catch {
    file = '';
  }
  if (!file) {
    if (res.code !== 0) {
      return { ok: false, error: 'مش قادر أنزّل الفيديو ده — ممكن يكون خاص أو أكبر من ١٥ ميجا.' };
    }
    return { ok: false, error: 'التنزيل خلص بس الملف مش موجود، جرّب تاني.' };
  }

  try {
    const buffer = fs.readFileSync(file);
    if (!buffer.length) return { ok: false, error: 'الملف نزل فاضي، جرّب لينك تاني.' };
    const ext = path.extname(file).replace('.', '') || info.ext || 'mp4';
    return {
      ok: true,
      buffer,
      ext,
      fileName: `${(info.title || 'video').replace(/[\\/:*?"<>|]/g, ' ').slice(0, 60) || 'video'}.${ext}`,
      caption: info.title || '',
    };
  } catch (err) {
    return { ok: false, error: `مش قادر أقرا الملف: ${err.message}` };
  } finally {
    try {
      fs.unlinkSync(file);
    } catch {
      /* اتمسح خلاص */
    }
  }
}

module.exports = { downloadVideo, findEngine, installEngine, enginePath, MAX_BYTES, MAX_SECONDS };
