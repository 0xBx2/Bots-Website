'use strict';

/**
 * فيديو كارت المطوّر.
 *
 * الفيديو مش مستخبي في الريبو — صاحبه بيرفعه في أي مكان وبيحط اللينك في
 * OWNER_VIDEO_URL. هنا بننزّله على ملف مؤقت، نبعت، ونمسحه.
 *
 * لينك mp4 مباشر بننزّله بنفسنا، وأي لينك تاني بيمشي على yt-dlp اللي .video
 * بيستخدمه (نفس الأداة المحلية، مفيش أي API خارجي).
 * القيود: MP4 و١٦ ميجا بالكتير — ده حد واتساب للفيديو.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const http = require('http');
const { downloadVideo } = require('./ytdlp');

const MAX_BYTES = 16 * 1024 * 1024;
const TIMEOUT = 60 * 1000;
const REDIRECTS = 4;

function tmpFile() {
  return path.join(os.tmpdir(), `haydra-owner-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`);
}

function remove(file) {
  try {
    fs.unlinkSync(file);
  } catch {
    /* اتمسح خلاص */
  }
}

/** أول ١٢ بايت بتقول إن الملف mp4 فعلاً مش صفحة ولا حاجة تانية */
function isMp4File(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const head = Buffer.alloc(12);
    const read = fs.readSync(fd, head, 0, 12, 0);
    fs.closeSync(fd);
    return read >= 12 && head.slice(4, 8).toString('latin1') === 'ftyp';
  } catch {
    return false;
  }
}

/**
 * تنزيل اللينك على ملف مؤقت مع سقف حجم أثناء التنزيل نفسه،
 * فما ينفعش حد يخلّينا ننزّل جيجا في الذاكرة.
 * بيرجع { ok, file, bytes } أو { ok: false, reason }.
 */
function fetchToFile(url, redirects = 0) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    if (redirects > REDIRECTS) return done({ ok: false, reason: 'redirects' });

    let req;
    try {
      const client = url.startsWith('http://') ? http : https;
      req = client.get(url, { headers: { 'user-agent': 'haydra-bot' }, timeout: TIMEOUT }, (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          let next = '';
          try {
            next = new URL(res.headers.location, url).toString();
          } catch {
            next = '';
          }
          if (!next) return done({ ok: false, reason: 'redirect' });
          return fetchToFile(next, redirects + 1).then(done);
        }
        if (status !== 200) {
          res.resume();
          return done({ ok: false, reason: 'status' });
        }
        // مش فيديو ولا ملف خام؟ يبقى صفحة ويب وسيبها لـ yt-dlp
        const type = String(res.headers['content-type'] || '').toLowerCase();
        if (type && !/^(video\/|application\/octet-stream|binary\/)/.test(type)) {
          res.resume();
          return done({ ok: false, reason: 'type' });
        }

        const file = tmpFile();
        const out = fs.createWriteStream(file);
        let bytes = 0;
        const fail = (reason) => {
          try {
            req.destroy();
          } catch {
            /* مقفول */
          }
          try {
            out.destroy();
          } catch {
            /* مقفول */
          }
          remove(file);
          done({ ok: false, reason });
        };

        res.on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes > MAX_BYTES) fail('too_big');
        });
        res.on('error', () => fail('network'));
        out.on('error', () => fail('write'));
        out.on('finish', () => {
          if (settled) return;
          out.close(() => {
            if (bytes > 0 && bytes <= MAX_BYTES) done({ ok: true, file, bytes });
            else fail('empty');
          });
        });
        res.pipe(out);
      });
      req.on('timeout', () => {
        try {
          req.destroy();
        } catch {
          /* مقفول */
        }
        done({ ok: false, reason: 'timeout' });
      });
      req.on('error', () => done({ ok: false, reason: 'network' }));
    } catch {
      done({ ok: false, reason: 'bad_url' });
    }
  });
}

/**
 * بيرجّع الفيديو جاهز للإرسال.
 * { ok: true, buffer } أو { ok: true, file, cleanup } — أو { ok: false } لو مفيش.
 * مفيش رسائل خطأ هنا: صاحب البوت مش عايز حد يشوف مشاكل الفيديو.
 */
async function getOwnerVideo(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) return { ok: false };

  const direct = await fetchToFile(url);
  if (direct.ok) {
    if (isMp4File(direct.file)) {
      return { ok: true, file: direct.file, cleanup: () => remove(direct.file) };
    }
    remove(direct.file);
  } else if (direct.reason === 'too_big') {
    // أكبر من حد واتساب — مفيش فايدة من yt-dlp
    return { ok: false };
  }

  // مش mp4 مباشر: بنجرب yt-dlp (يوتيوب، درايف، أي حاجة بيعرفها)
  const res = await downloadVideo(url);
  if (!res.ok || !res.buffer || !res.buffer.length) return { ok: false };
  if (res.ext !== 'mp4' || res.buffer.length > MAX_BYTES) return { ok: false };
  return { ok: true, buffer: res.buffer };
}

module.exports = { getOwnerVideo, MAX_BYTES };
