'use strict';

const config = require('../config');

/**
 * .play — بتحمّل الأغنية (صوت) وتبعت البوستر بتاعها مع الاسم والفنان.
 *
 * كل حاجة بتشتغل محليًا بأداة yt-dlp على السيرفر نفسه: مفيش أي API خارجي ولا
 * مفتاح ولا سيرفر وسيط. الصوت بيتنزّل زي ما هو (m4a/webm/ogg) من غير أي إعادة
 * ترميز. اللي بييجي من HLS (ساوند كلاود) بيطلع MP4 مقسّم وواتساب مش بيشغّله،
 * فبنحوّله m4a عادي بـ ffmpeg بـ copy بس (من غير ما نعيد ترميز الصوت).
 *
 * الأداة بتتلقى في أول استخدام لو مش موجودة، وبتتحفظ في data/bin عشان تفضل
 * بعد أي رفع جديد للملفات.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const { spawn, spawnSync } = require('child_process');
const { startWait } = require('../lib/wait');
const { isHostAllowed } = require('../lib/hosts');

const MAX_AUDIO = 16 * 1024 * 1024; // حد واتساب للصوت
const MAX_POSTER = 6 * 1024 * 1024;
const MAX_SECONDS = 20 * 60; // أطول من كده غالبًا مش أغنية
const PROBE_TIMEOUT = 45 * 1000;
const DOWNLOAD_TIMEOUT = 150 * 1000;
const ENGINE_PY_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';
const ENGINE_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux';

const COMMON_ARGS = ['--no-playlist', '--no-warnings', '--no-progress', '--no-cache-dir', '--socket-timeout', '20', '--retries', '2'];

/** مجلد data نفسه اللي فيه قاعدة البيانات — بيفضل بعد أي رفع جديد. */
function dataDir() {
  const dbFile = process.env.DB_FILE || path.join(__dirname, '..', '..', 'data', 'haydra.db');
  return path.dirname(path.resolve(dbFile));
}

function enginePath() {
  return path.join(dataDir(), 'bin', 'yt-dlp');
}

/**
 * أداة yt-dlp_linux مبنية بـ PyInstaller: كل تشغيل بيفك نفسه في فولدر مؤقت
 * (_MEI...). لو /tmp صغير أو في الرام أو noexec، بتفشل بـ [PYI-..:ERROR].
 * عشان كده بنخليها تفك في data/tmp-yt (على الهارد)، وبننضّف بقايا التشغيلات
 * اللي اتقتلت.
 */
function ytTmpDir() {
  const dir = path.join(dataDir(), 'tmp-yt');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* مش مشكلة */ }
  return dir;
}

function ytEnv() {
  return { ...process.env, TMPDIR: ytTmpDir() };
}

function sweepStale(maxAgeMs) {
  for (const dir of [ytTmpDir(), require('os').tmpdir()]) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names) {
      if (!name.startsWith('_MEI')) continue;
      const full = path.join(dir, name);
      try {
        if (Date.now() - fs.statSync(full).mtimeMs >= maxAgeMs) fs.rmSync(full, { recursive: true, force: true });
      } catch { /* اتمسح أو مش بتاعنا */ }
    }
  }
}

const PYI_RE = /PYI-\d+:ERROR|Failed to extract|decompression resulted/i;

/** فحص حقيقي: --version بيرجّع رقم إصدار، و--list-extractors بيشغّل بايثون جوّه الأداة فعلًا. */
function engineWorks(file) {
  const v = spawnSync(file, ['--version'], { timeout: 30000, env: ytEnv(), encoding: 'utf8' });
  if (!v || v.status !== 0 || !/^\d{4}\.\d+/.test(String(v.stdout || '').trim())) return false;
  const l = spawnSync(file, ['--list-extractors'], { timeout: 45000, env: ytEnv(), encoding: 'utf8' });
  return !!l && l.status === 0 && /youtube/i.test(String(l.stdout || ''));
}

function usable(file) {
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size < 1024 * 1024) return false;
    try {
      fs.accessSync(file, fs.constants.X_OK);
    } catch {
      // الملف موجود بس مش قابل للتنفيذ (رفع من ويندوز مثلًا) — بنصلّحه
      fs.chmodSync(file, 0o755);
    }
    return true;
  } catch {
    return false;
  }
}

function findEngine() {
  const custom = process.env.YTDLP_PATH;
  if (custom && usable(custom)) return custom;
  const local = path.join(__dirname, '..', '..', 'bin', 'yt-dlp');
  if (usable(local)) return local;
  const installed = enginePath();
  if (usable(installed)) return installed;
  // آخر حل: أداة متسطّبة على النظام
  const probe = spawnSync('yt-dlp', ['--version'], { timeout: 8000, stdio: 'ignore' });
  if (probe.status === 0) return 'yt-dlp';
  return null;
}

/** تنزيل الأداة مرة واحدة (41 ميجا) — بيرجع المسار أو null. */
function installEngine(onTick, target, url) {
  const dest = target || enginePath();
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
          let got = 0;
          const out = fs.createWriteStream(tmp);
          res.on('data', (c) => {
            got += c.length;
            if (onTick && got % (10 * 1024 * 1024) < c.length) onTick(got);
          });
          res.pipe(out);
          out.on('finish', () => {
            out.close(() => {
              try {
                fs.chmodSync(tmp, 0o755);
                fs.renameSync(tmp, dest);
                // الملف لازم يشتغل فعلًا (--version) قبل ما نعتمده
                if (!engineWorks(dest)) {
                  console.error('  [play] الأداة اللي اتنزّلت ما اشتغلتش في الفحص — اتشالت');
                  try { fs.unlinkSync(dest); } catch { /* مش موجود */ }
                  return finish(null);
                }
                return finish(dest);
              } catch {
                return finish(null);
              }
            });
          });
          out.on('error', () => finish(null));
        })
        .on('error', () => finish(null));
    };
    const finish = (value) => {
      if (!value) {
        try { fs.unlinkSync(tmp); } catch { /* مش موجود */ }
      }
      resolve(value);
    };
    get(url || ENGINE_URL, 0);
  });
}

/**
 * تحديث الأداة اللي في data/bin: بينزّل النسخة الجديدة جنب القديمة، يتأكد إنها
 * بتشتغل، يبدّل، ويتأكد تاني — ولو أي خطوة فشلت بيرجّع القديمة زي ما كانت.
 * الأدوات اللي من YTDLP_PATH أو bin/ أو النظام مش بنلمسها.
 */
async function updateEngine() {
  const dest = enginePath();
  if (!usable(dest)) return { ok: false, reason: 'no-managed-binary' };
  const fresh = dest + '.new';
  const backup = dest + '.bak';
  try { fs.unlinkSync(fresh); } catch { /* مش موجود */ }
  const got = await installEngine(null, fresh);
  if (!got) return { ok: false, reason: 'download-or-check-failed' };
  try {
    try { fs.unlinkSync(backup); } catch { /* مش موجود */ }
    fs.renameSync(dest, backup);
    fs.renameSync(fresh, dest);
    if (!engineWorks(dest)) throw new Error('النسخة الجديدة ما اشتغلتش');
    jsRuntimeCache.clear();
    console.log('  [play] yt-dlp اتحدّث');
    return { ok: true };
  } catch (err) {
    console.error('  [play] تحديث yt-dlp فشل — رجّعت القديمة:', err.message);
    try { fs.unlinkSync(dest); } catch { /* مش موجود */ }
    try { fs.renameSync(backup, dest); } catch { /* مفيش نسخة قديمة */ }
    try { fs.unlinkSync(fresh); } catch { /* مش موجود */ }
    return { ok: false, reason: 'swap-failed' };
  }
}

/**
 * لو الأداة المبنية بـ PyInstaller مش راضية تشتغل على السيرفر ده، وفي python3:
 * بننزّل نسخة zipapp (ملف بايثون عادي، مفيش فك في tmp) مكانها، بنفس الأمان
 * والرجوع للقديمة لو فشلت.
 */
let zipappTried = false;
async function switchToZipapp() {
  if (zipappTried) return false;
  zipappTried = true;
  const dest = enginePath();
  if (!usable(dest)) return false;
  const py = spawnSync('python3', ['--version'], { timeout: 8000, encoding: 'utf8' });
  if (!py || py.status !== 0) {
    console.error('  [play] مفيش python3 على السيرفر — مش هينفع نسخة zipapp');
    return false;
  }
  const fresh = dest + '.new';
  const backup = dest + '.bak';
  try { fs.unlinkSync(fresh); } catch { /* مش موجود */ }
  const got = await installEngine(null, fresh, ENGINE_PY_URL);
  if (!got) return false;
  try {
    try { fs.unlinkSync(backup); } catch { /* مش موجود */ }
    fs.renameSync(dest, backup);
    fs.renameSync(fresh, dest);
    if (!engineWorks(dest)) throw new Error('zipapp ما اشتغلتش');
    console.log('  [play] اتحوّلت لنسخة zipapp (python3)');
    return true;
  } catch (err) {
    console.error('  [play] zipapp فشلت — رجّعت القديمة:', err.message);
    try { fs.unlinkSync(dest); } catch { /* مش موجود */ }
    try { fs.renameSync(backup, dest); } catch { /* مفيش */ }
    return false;
  }
}

// تحديث بعد التشغيل بنص دقيقة وبعدها كل أسبوع (YTDLP_AUTOUPDATE=0 بيقفله)
const WEEK = 7 * 24 * 60 * 60 * 1000;
if (process.env.YTDLP_AUTOUPDATE !== '0') {
  const first = setTimeout(() => { updateEngine().catch(() => null); }, 30 * 1000);
  const weekly = setInterval(() => { updateEngine().catch(() => null); }, WEEK);
  first.unref?.();
  weekly.unref?.();
}

// لما يوتيوب يحجب السيرفر: «Sign in to confirm you're not a bot» / 429 / 403
const BLOCKED_RE = /sign in|not a bot|confirm you.?re not|429|too many requests|http error 403|captcha/i;
// عملاء يوتيوب البديلة بنجرّبها بالترتيب لو المحاولة الأولى فشلت
const ALT_CLIENTS = ['ios', 'tv', 'web_safari'];
const clientArgs = (client) => (client ? ['--extractor-args', `youtube:player_client=${client}`] : []);

/**
 * كوكيز اختيارية: لو في data/cookies.txt بنديها لـ yt-dlp (كنسخة مؤقتة عشان
 * الأداة بتعيد كتابة الملف). محتوى الملف مش بيتطبع في أي لوج.
 */
function cookiesFile() {
  return path.join(dataDir(), 'cookies.txt');
}

function prepareCookies() {
  try {
    const src = cookiesFile();
    if (!fs.statSync(src).isFile()) return null;
    const tmp = path.join(require('os').tmpdir(), `haydra-ck-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);
    fs.copyFileSync(src, tmp);
    fs.chmodSync(tmp, 0o600);
    return tmp;
  } catch {
    return null;
  }
}

function runOnce(bin, args, { timeout = PROBE_TIMEOUT, collect = false, maxBytes = 0 } = {}) {
  // كوكيز يوتيوب ما بتتبعتش لساوند كلاود أبدًا
  const ck = args.some((a) => /scsearch|soundcloud\.com/i.test(String(a))) ? null : prepareCookies();
  const dropCookies = () => { if (ck) { try { fs.unlinkSync(ck); } catch { /* اتمسح */ } } };
  return new Promise((resolve0) => {
    const resolve = (value) => { dropCookies(); resolve0(value); };
    let child;
    try {
      child = spawn(bin, [...jsRuntimeArgs(bin), ...(ck ? ['--cookies', ck] : []), ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: ytEnv() });
    } catch (err) {
      return resolve({ ok: false, stdout: Buffer.alloc(0), stderr: String(err.message) });
    }
    const out = [];
    let size = 0;
    let stderr = '';
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        try { child.kill('SIGKILL'); } catch { /* خلص خلاص */ }
      }
    }, timeout);
    timer.unref?.();

    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      out.push(chunk);
      if (maxBytes && size > maxBytes) {
        try { child.kill('SIGKILL'); } catch { /* خلص خلاص */ }
      }
    });
    child.stderr.on('data', (chunk) => {
      // بنحتفظ بآخر جزء بس — رسائل yt-dlp طويلة
      stderr = (stderr + chunk.toString()).slice(-600);
    });
    child.on('error', (err) => {
      done = true;
      clearTimeout(timer);
      resolve({ ok: false, stdout: Buffer.alloc(0), stderr: err.message, tooBig: false });
    });
    child.on('close', (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const buffer = Buffer.concat(out);
      resolve({
        ok: code === 0 || (maxBytes > 0 && buffer.length >= maxBytes),
        stdout: buffer,
        stderr,
        tooBig: maxBytes > 0 && buffer.length > maxBytes,
      });
    });
  });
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
    const probe = spawnSync(bin, [...args, '--version'], { timeout: 30000, env: ytEnv(), stdio: 'ignore' });
    supported = !!probe && probe.status === 0;
  } catch {
    supported = false;
  }
  if (!supported) console.error('  [play] نسخة yt-dlp دي مش بتدعم --js-runtimes — بنكمّل من غيره');
  const out = supported ? args : [];
  jsRuntimeCache.set(bin, out);
  return out;
}
const NO_FORMAT_RE = /requested format is not available|page needs to be reloaded/i;

/**
 * تشغيل yt-dlp. لو الأداة نفسها فشلت في الفك (PYI): ننضّف ونعيد مرة، ولو فضلت
 * نحوّل لنسخة zipapp لو في python3. السبب بيتسجّل في اللوج بوضوح.
 */
async function run(bin, args, opts) {
  let res = await runOnce(bin, args, opts);
  if (!PYI_RE.test(String(res.stderr || ''))) return res;
  console.error('  [play] الأداة نفسها فشلت في الفك (PyInstaller) — بنضّف وبنعيد المحاولة');
  sweepStale(0);
  res = await runOnce(bin, args, opts);
  if (!PYI_RE.test(String(res.stderr || ''))) return res;
  if (await switchToZipapp()) res = await runOnce(bin, args, opts);
  if (PYI_RE.test(String(res.stderr || ''))) {
    console.error('  [play] الأداة لسه مش شغالة. امسح data/bin/yt-dlp وريستارت عشان تتنزّل من جديد.');
  }
  return res;
}

sweepStale(10 * 60 * 1000);

function isUrl(text) {
  return /^https?:\/\//i.test(text);
}

/** اسم الأغنية والفنان والبوستر — من غير تنزيل. */
async function probe(bin, target, client, info = {}) {
  const res = await run(bin, [
    ...COMMON_ARGS,
    ...clientArgs(client),
    '-s',
    '-f',
    'bestaudio[ext=m4a]/bestaudio/best',
    '--print',
    '%(.{title,uploader,channel,duration,thumbnail,webpage_url,ext,view_count,like_count,upload_date})j',
    target,
  ]);
  const text = res.stdout.toString().trim();
  const line = text.split('\n').filter((l) => l.trim().startsWith('{')).pop();
  if (!line) {
    // السبب الحقيقي في اللوج بس — الرد للمستخدم ما اتغيّرش
    info.stderr = String(res.stderr || '');
    if (NO_FORMAT_RE.test(info.stderr)) console.error('  [play] مفيش صيغ متاحة — غالبًا تحدّي جافاسكربت ليوتيوب مش متحلّ (محتاج node وyt-dlp حديث) أو الكوكيز منتهية');
    console.error(`  [play] البحث فشل (${target.slice(0, 60)}) client=${client || 'default'} ok=${res.ok} stderr=${String(res.stderr || '').replace(/\s+/g, ' ').slice(-400)}`);
    return null;
  }
  try {
    const meta = JSON.parse(line);
    if (!meta || !meta.webpage_url) return null;
    meta._client = client || '';
    return meta;
  } catch {
    return null;
  }
}

async function fetchPoster(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'haydra-bot' }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) return null;
    const type = String(res.headers.get('content-type') || '');
    if (!type.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_POSTER) return null;
    return buf;
  } catch {
    return null;
  }
}

/** نوع الملف من أول بايتات الصوت — من غير أي مكتبة تحويل. */function audioMime(buffer, ext) {
  if (buffer.length > 12 && buffer.slice(4, 8).toString('latin1') === 'ftyp') return { mime: 'audio/mp4', ext: 'm4a' };
  if (buffer.length > 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { mime: 'audio/webm', ext: 'webm' };
  }
  if (buffer.length > 4 && buffer.slice(0, 4).toString('latin1') === 'OggS') return { mime: 'audio/ogg', ext: 'ogg' };
  if (buffer.length > 3 && buffer.slice(0, 3).toString('latin1') === 'ID3') return { mime: 'audio/mpeg', ext: 'mp3' };
  if (String(ext || '').toLowerCase() === 'm4a') return { mime: 'audio/mp4', ext: 'm4a' };
  return { mime: 'application/octet-stream', ext: ext || 'bin' };
}

/** صوت HLS بييجي MP4 مقسّم: بوكسات moof وجدول العينات فاضي. */
const MOOF = Buffer.from('moof');
function isFragmented(buffer) {
  return Buffer.isBuffer(buffer) && buffer.includes(MOOF);
}

/**
 * بيحوّل الـ MP4 المقسّم لـ m4a عادي بـ ffmpeg (copy، من غير إعادة ترميز).
 * واتساب بيقول على الملف المقسّم «Couldn't download audio» لأن جدول العينات
 * فاضي عنده. لو التحويل فشل أو مفيش ffmpeg بيرجع الملف زي ما هو.
 */
function flattenM4a(buffer) {
  if (!isFragmented(buffer)) return buffer;
  const sound = require('../lib/soundsticker');
  const stamp = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const inFile = path.join(ytTmpDir(), `play-${stamp}.m4a`);
  const outFile = path.join(ytTmpDir(), `play-${stamp}-flat.m4a`);
  try {
    fs.writeFileSync(inFile, buffer);
    const res = spawnSync(
      sound.ffmpeg(),
      ['-v', 'error', '-y', '-i', inFile, '-c', 'copy', '-map_chapters', '-1', '-movflags', '+faststart', '-f', 'mp4', outFile],
      { timeout: 60000, env: ytEnv() }
    );
    if (!res || res.status !== 0) {
      console.error(`  [play] تحويل الصوت المقسّم فشل: ${String((res && res.stderr) || '').replace(/\s+/g, ' ').slice(-300)}`);
      return buffer;
    }
    const flat = fs.readFileSync(outFile);
    return flat.length && !isFragmented(flat) ? flat : buffer;
  } catch (err) {
    console.error('  [play] تحويل الصوت المقسّم فشل:', err.message);
    return buffer;
  } finally {
    try { fs.unlinkSync(inFile); } catch { /* مش موجود */ }
    try { fs.unlinkSync(outFile); } catch { /* مش موجود */ }
  }
}

/** أرقام بفواصل: 1234567 → 1,234,567 */
function num(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '';
  return Math.round(n).toLocaleString('en-US');
}

/** 20100616 → 2010-06-16 */
function dateOf(value) {
  const text = String(value || '');
  if (!/^\d{8}$/.test(text)) return '';
  return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
}

// الفريم قصير عشان ما يلفّش على شاشات الموبايل الضيقة، والخط الفاصل بنفس عرضه
const CARD_HEADER = '╭──〔 🎵 NOW PLAYING 〕──╮';
const CARD_RULE = '─'.repeat(24);
const CARD_CREDIT = config.brand.footer;
const TITLE_MAX = 52; // أقصى طول لسطر الاسم (مع اللافتة يفضل تحت ٦٤)
const CHANNEL_MAX = 40; // أقصى طول لاسم الفنان/القناة

// الأمر ده يوتيوب بس — البحث واللينك الاتنين
const PLAY_HOSTS = ['youtube.com', 'youtu.be', 'youtube-nocookie.com'];

/**
 * كارت الأغنية زي الكارت القديم بالظبط: هيدر، سطر الاسم (والجزء العربي تحته)،
 * الفنان/القناة، المدة، المشاهدات، اللينك، الخط الفاصل، وسطر التوقيع.
 * كل السطور بنفس الحجم — مفيش خط كبير وصغير.
 */
/** عنوان أو اسم فنان نضيف: من غير سطور جديدة أو مسافات زيادة */
function cleanText(value) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** النص الطويل بيتقصّر بعلامة … بدل ما يلفّ على تلات سطور */
function clip(text, max) {
  const s = String(text || '');
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function buildCard(meta) {
  const title = cleanText(meta.title) || 'أغنية';
  // العنوان اللي جاي "إنجليزي | عربي" بيتقسم سطرين زي الكارت القديم
  const parts = title.split('|').map((p) => cleanText(p)).filter(Boolean);
  const head = clip(parts[0] || title, TITLE_MAX);
  const second = clip(parts.slice(1).join(' — '), TITLE_MAX);
  const channel = clip(cleanText(meta.channel || meta.uploader), CHANNEL_MAX);

  const lines = [CARD_HEADER, ''];
  lines.push(`🔉 الاسم: ${head}${second ? ' |' : ''}`);
  if (second) lines.push(second);
  if (channel) lines.push(`👤 الفنان / القناة: ${channel}`);
  if (Number(meta.duration) > 0) lines.push(`⏱ المدة: ${clock(meta.duration)}`);
  if (num(meta.view_count)) lines.push(`👁 المشاهدات: ${num(meta.view_count)}`);
  lines.push('');
  lines.push(CARD_RULE);
  lines.push(CARD_CREDIT);
  return lines.join('\n');
}

function clock(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** اسم ملف آمن لو احتجنا نبعته كملف. */
function safeName(title, ext) {
  const base = String(title || 'song')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return `${base || 'song'}.${ext}`;
}

module.exports = {
  name: 'play',
  aliases: ['اغنية', 'أغنية', 'song', 'mp3'],
  category: 'معلومات',
  description: 'بينزّل الأغنية ويبعت البوستر بتاعها مع الاسم والفنان وبعدها الصوت',
  detail:
    'اكتب اسم الأغنية أو حط لينك يوتيوب. البوت بيبعت صورة البوستر ومعاها كارت الأغنية ' +
    '(الاسم والفنان/القناة والمدة والمشاهدات واللينك)، وبعدها ملف الصوت نفسه. ' +
    'التنزيل بيحصل على السيرفر بأداة yt-dlp من غير أي API خارجي، والصوت بيتقبل زي ما هو ' +
    'من غير إعادة ترميز (تحويل الحاوية بس لو جت مقسّمة من HLS). حد أقصى 16 ميجا و20 دقيقة للأغنية الواحدة.',
  usage: '.play [اسم الأغنية أو اللينك]',
  examples: ['.play تملي معاك عمرو دياب', '.play https://youtu.be/xxxxxxx'],
  quota: 'downloads',
  buildCard,
  updateEngine,
  flattenM4a,
  isFragmented,
  async run({ sock, msg, args, reply }) {
    const query = String(args.join(' ') || '').trim();
    if (!query) {
      reply('اكتب اسم الأغنية أو اللينك بعد الأمر.\nمثال: .play تملي معاك عمرو دياب');
      return;
    }

    const jid = msg.key.remoteJid;
    const send = (content) => sock.sendMessage(jid, content, { quoted: msg });

    // ⏳ على رسالة المستخدم بدل نص الانتظار — بيتحوّل ✅ لما الأغنية تتبعت، وبيتشال لو فشلنا
    const wait = await startWait(sock, msg);
    try {
      let bin = findEngine();
      if (!bin) {
        bin = await installEngine();
        if (!bin) {
          reply('مش قادر أنزّل أداة التنزيل دلوقتي. جرّب تاني بعد شوية، ولو فضلت المشكلة قول للمطوّر.');
          return;
        }
      }

      // اللينك لازم يكون من موقع مدعوم — أي عنوان تاني (داخلي مثلًا) مش بيتبعت للأداة
      if (isUrl(query) && !isHostAllowed(query, PLAY_HOSTS)) {
        reply('اللينك ده مش من المواقع المدعومة. الأمر ده بياخد لينك يوتيوب، أو اكتب اسم الأغنية.');
        return;
      }

      // لينك زي ما هو، أو بحث يوتيوب وبعده ساوند كلاود كاحتياطي
      const targets = isUrl(query) ? [query] : [`ytsearch1:${query}`, `scsearch1:${query}`];
      let meta = null;
      let blocked = false;
      for (const target of targets) {
        const info = {};
        meta = await probe(bin, target, '', info);
        // فشل أو بحث فاضي: نجرّب عملاء يوتيوب البديلة قبل ما نستسلم
        const isSc = /^scsearch/.test(target);
        for (const client of meta || isSc ? [] : ALT_CLIENTS) {
          if (BLOCKED_RE.test(info.stderr || '')) blocked = true;
          meta = await probe(bin, target, client, info);
          if (meta) break;
        }
        if (!meta && BLOCKED_RE.test(info.stderr || '')) blocked = true;
        if (meta) { blocked = false; break; }
      }
      if (!meta) {
        reply(
          blocked
            ? 'يوتيوب حاجب السيرفر دلوقتي. جرّب كمان شوية.'
            : 'مش لاقي الأغنية دي. جرّب تكتب الاسم بشكل أوضح أو ابعت لينك.'
        );
        return;
      }

      const duration = Number(meta.duration) || 0;
      if (duration > MAX_SECONDS) {
        reply(`الأغنية دي طويلة (${clock(duration)}) — الأقصى ${MAX_SECONDS / 60} دقيقة.`);
        return;
      }

      const card = buildCard(meta);
      const poster = await fetchPoster(meta.thumbnail);

      const audio = await run(
        bin,
        [...COMMON_ARGS, ...clientArgs(meta._client), '-f', 'bestaudio[ext=m4a]/bestaudio/best', '-o', '-', meta.webpage_url],
        { timeout: DOWNLOAD_TIMEOUT, collect: true, maxBytes: MAX_AUDIO }
      );

      if (!audio.stdout.length) {
        console.error(`  [play] التنزيل فشل ok=${audio.ok} bytes=0 stderr=${String(audio.stderr || '').replace(/\s+/g, ' ').slice(-400)}`);
        reply(
          BLOCKED_RE.test(String(audio.stderr || ''))
            ? 'يوتيوب حاجب السيرفر دلوقتي. جرّب كمان شوية.'
            : 'الأغنية موجودة بس التنزيل فشل. جرّب تاني أو جرّب لينك تاني.'
        );
        return;
      }
      if (audio.tooBig || audio.stdout.length >= MAX_AUDIO) {
        reply('حجم الأغنية أكبر من 16 ميجا — واتساب مش هيقبلها.');
        return;
      }

      const audioBuf = flattenM4a(audio.stdout);
      const { mime, ext } = audioMime(audioBuf, meta.ext);

      // الكارت زي ما هو بالظبط، بس بيتبعت مرة واحدة: كابشن على البوستر
      if (poster) {
        try {
          await send({ image: poster, caption: card });
        } catch (err) {
          console.error('  مش قادر أبعت البوستر:', err.message);
          await send({ text: card }).catch(() => null);
        }
      } else {
        try {
          await send({ text: card });
        } catch (err) {
          console.error('  مش قادر أبعت الكارت:', err.message);
        }
      }

      try {
        if (mime.startsWith('audio/') && !isFragmented(audioBuf)) {
          await send({ audio: audioBuf, mimetype: mime, ptt: false });
        } else {
          // مش صوت عادي، أو لسه مقسّم (مفيش ffmpeg): نبعته كملف يفتح عند الكل
          await send({
            document: audioBuf,
            mimetype: mime.startsWith('audio/') ? mime : 'application/octet-stream',
            fileName: safeName(meta.title || 'song', ext),
          });
        }
      await wait.ok();
      } catch (err) {
        console.error('  مش قادر أبعت الصوت:', err.message);
        await reply('نزّلت الأغنية بس مش قادر أبعتها. جرّب تاني.').catch(() => null);
      }
    } finally {
      await wait.cancel();
    }
  },
};
