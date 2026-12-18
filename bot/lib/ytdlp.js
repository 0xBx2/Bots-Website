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

// ── نفس حماية .play: فك الأداة على الهارد، كوكيز اختيارية، وعملاء يوتيوب بديلة ──

/** الأداة مبنية بـ PyInstaller وبتفك نفسها كل تشغيل — بنخليها تفك في data/tmp-yt مش /tmp. */
function ytTmpDir() {
  const dir = path.join(dataDir(), 'tmp-yt');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* مش مشكلة */ }
  return dir;
}

function sweepStale(maxAgeMs) {
  for (const dir of [ytTmpDir(), os.tmpdir()]) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names) {
      if (!name.startsWith('_MEI')) continue;
      const full = path.join(dir, name);
      try {
        if (Date.now() - fs.statSync(full).mtimeMs >= maxAgeMs) fs.rmSync(full, { recursive: true, force: true });
      } catch { /* اتمسح */ }
    }
  }
}

const PYI_RE = /PYI-\d+:ERROR|Failed to extract|decompression resulted/i;
// لما يوتيوب يحجب السيرفر
const BLOCKED_RE = /sign in|not a bot|confirm you.?re not|429|too many requests|http error 403|captcha/i;
const ALT_CLIENTS = ['ios', 'tv', 'web_safari'];
const clientArgs = (client) => (client ? ['--extractor-args', `youtube:player_client=${client}`] : []);
const isYoutubeArgs = (args) => args.some((a) => /youtube\.com|youtu\.be|youtube-nocookie\.com|ytsearch/i.test(String(a)));

/** كوكيز يوتيوب الاختيارية (data/cookies.txt) كنسخة مؤقتة، ولليوتيوب بس */
function prepareCookies(args) {
  if (!isYoutubeArgs(args)) return null;
  try {
    const src = path.join(dataDir(), 'cookies.txt');
    if (!fs.statSync(src).isFile()) return null;
    const tmp = path.join(os.tmpdir(), `haydra-ck-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);
    fs.copyFileSync(src, tmp);
    fs.chmodSync(tmp, 0o600);
    return tmp;
  } catch {
    return null;
  }
}


/**
 * يوتيوب بقى بيطلب حل تحدّي جافاسكربت (signature / n) عشان يدّي الصيغ؛ من غيره
 * yt-dlp بيشوف صور بس ويقول "Requested format is not available". بنديله node
 * اللي شغّال بيه البوت نفسه (--js-runtimes). الإصدارات القديمة اللي ما تعرفش
 * الخيار بنتخطاه عشان ما تقعش.
 */
const jsRuntimeCache = new Map();
function jsRuntimeArgs(bin) {
  if (process.env.YTDLP_JS_RUNTIME === '0') return [];
  if (jsRuntimeCache.has(bin)) return jsRuntimeCache.get(bin);
  const args = ['--js-runtimes', `node:${process.execPath}`];
  let supported = false;
  try {
    const probe = spawnSync(bin, [...args, '--version'], { timeout: 30000, env: { ...process.env, TMPDIR: ytTmpDir() }, stdio: 'ignore' });
    supported = !!probe && probe.status === 0;
  } catch {
    supported = false;
  }
  if (!supported) console.error('  [video] نسخة yt-dlp دي مش بتدعم --js-runtimes — بنكمّل من غيره');
  const out = supported ? args : [];
  jsRuntimeCache.set(bin, out);
  return out;
}
const NO_FORMAT_RE = /requested format is not available|page needs to be reloaded/i;

/** تشغيل yt-dlp مرة، وفشل الفك (PYI) بيتعاد مرة بعد التنضيف */
async function run(bin, args, timeout) {
  let res = await runOnce(bin, args, timeout);
  if (!PYI_RE.test(String(res.stderr || ''))) return res;
  console.error('  [video] الأداة نفسها فشلت في الفك (PyInstaller) — بنضّف وبنعيد المحاولة');
  sweepStale(0);
  res = await runOnce(bin, args, timeout);
  if (PYI_RE.test(String(res.stderr || ''))) {
    console.error('  [video] الأداة لسه مش شغالة. امسح data/bin/yt-dlp وريستارت عشان تتنزّل من جديد.');
  }
  return res;
}

sweepStale(10 * 60 * 1000);

/** تشغيل yt-dlp وانتظار النتيجة */
function runOnce(bin, args, timeout) {
  const ck = prepareCookies(args);
  const dropCookies = () => { if (ck) { try { fs.unlinkSync(ck); } catch { /* اتمسح */ } } };
  return new Promise((resolve0) => {
    const resolve = (value) => { dropCookies(); resolve0(value); };
    let child;
    try {
      child = spawn(bin, [...jsRuntimeArgs(bin), ...(ck ? ['--cookies', ck] : []), ...args], {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, TMPDIR: ytTmpDir() },
      });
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
async function probe(bin, url, client) {
  const res = await run(bin, [...COMMON, ...clientArgs(client), '-J', url], PROBE_TIMEOUT);
  if (res.code !== 0) {
    console.error(`  [video] القراءة فشلت client=${client || 'default'} code=${res.code} stderr=${String(res.stderr || '').replace(/\s+/g, ' ').slice(-300)}`);
    return { ok: false, blocked: BLOCKED_RE.test(String(res.stderr || '')), error: 'مش قادر أقرا اللينك ده. اتأكد إنه شغال ومش خاص.' };
  }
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
    client: client || '',
  };
}

/**
 * ينزّل الفيديو ويرجّعه في الذاكرة.
 * بيرجع { ok: true, buffer, mimetype, fileName, caption } أو { ok: false, error }.
 */
async function downloadVideo(url) {
  const bin = findEngine() || (await installEngine());
  if (!bin) return { ok: false, error: 'أداة التنزيل مش موجودة ومش قادر أنزّلها دلوقتي، جرّب بعد شوية.' };

  let info = await probe(bin, url, '');
  // يوتيوب بس: لو فشل نجرّب عملاء بديلة قبل ما نستسلم
  if (!info.ok && isYoutubeArgs([url])) {
    let blocked = !!info.blocked;
    for (const client of ALT_CLIENTS) {
      const again = await probe(bin, url, client);
      if (again.ok) { info = again; break; }
      if (again.blocked) blocked = true;
    }
    if (!info.ok && blocked) return { ok: false, error: 'يوتيوب حاجب السيرفر دلوقتي. جرّب كمان شوية.' };
  }
  if (!info.ok) return info;
  if (info.duration > MAX_SECONDS) return { ok: false, error: 'الفيديو أطول من ٣٠ دقيقة — مش هينفع يتبعت على واتساب.' };
  if (!info.hasVideo) return { ok: false, error: 'اللينك ده صوت من غير فيديو — لو عايز الصوت استخدم .play' };

  const tmp = path.join(os.tmpdir(), `haydra-video-${Date.now()}`);
  const args = [
    ...COMMON,
    ...clientArgs(info.client),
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

  // ملفات yt-dlp المؤقتة (.part / .ytdl) مش نتيجة: لو العملية اتقتلت (مهلة) أو
  // وقفت في النص، الملف الناقص بيفضل على الديسك. قبل كده كان بيتقرا ويتحسب
  // فيديو، وextname بيرجّع «part»، فيتبعت للمستخدم كمستند اسمه «اسم الفيديو.part».
  const isPartial = (name) => /\.(part|ytdl)$/i.test(name);
  const dropPartials = () => {
    try {
      for (const name of fs.readdirSync(os.tmpdir())) {
        if (name.startsWith(path.basename(tmp) + '.') && isPartial(name)) {
          try {
            fs.unlinkSync(path.join(os.tmpdir(), name));
          } catch {
            /* اتمسح خلاص */
          }
        }
      }
    } catch {
      /* مش مشكلة */
    }
  };

  let file = '';
  try {
    file = fs
      .readdirSync(os.tmpdir())
      .filter((name) => name.startsWith(path.basename(tmp) + '.') && !isPartial(name))
      .map((name) => path.join(os.tmpdir(), name))
      .sort()[0] || '';
  } catch {
    file = '';
  }
  if (!file) {
    dropPartials();
    if (res.code !== 0) {
      console.error(`  [video] التنزيل فشل code=${res.code} stderr=${String(res.stderr || '').replace(/\s+/g, ' ').slice(-300)}`);
      if (BLOCKED_RE.test(String(res.stderr || ''))) return { ok: false, error: 'يوتيوب حاجب السيرفر دلوقتي. جرّب كمان شوية.' };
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
