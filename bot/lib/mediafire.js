'use strict';

/**
 * تنزيل من ميديافاير: بنقرا صفحة اللينك، بنلاقي لينك التنزيل المباشر، وبننزّله.
 * كله https عادي من غير أي API key.
 */

const https = require('https');
const { isHostAllowed } = require('./hosts');

const MAX_BYTES = 60 * 1024 * 1024;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

function fetchUrl(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) {
      reject(new Error('تحويلات كتير'));
      return;
    }
    https
      .get(url, { headers: { 'user-agent': UA } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          resolve(fetchUrl(res.headers.location, redirects + 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`رد ${res.statusCode}`));
          return;
        }
        resolve(res);
      })
      .on('error', reject);
  });
}

function toBuffer(res, limit = MAX_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    res.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        res.destroy();
        reject(new Error('الملف أكبر من الحد'));
        return;
      }
      chunks.push(chunk);
    });
    res.on('end', () => resolve(Buffer.concat(chunks)));
    res.on('error', reject);
  });
}

/** بيرجع { ok, buffer, fileName } أو { ok:false, error } */
async function downloadMediafire(url) {
  // اللينك نفسه لازم يكون على ميديافاير بالظبط (أو subdomain منه) —
  // مش أي لينك فيه كلمة mediafire.com في النص
  if (!isHostAllowed(url, ['mediafire.com'])) return { ok: false, error: 'ده مش لينك ميديافاير.' };
  let page;
  try {
    const res = await fetchUrl(url);
    page = (await toBuffer(res, 5 * 1024 * 1024)).toString('utf8');
  } catch (err) {
    return { ok: false, error: `مش قادر أفتح اللينك: ${err.message}` };
  }

  const direct = /href="(https:\/\/download[^"]+mediafire\.com[^"]+)"/i.exec(page) || /id="downloadButton"[^>]*href="([^"]+)"/i.exec(page);
  const fileName =
    (/<div class="filename">([^<]+)<\/div>/i.exec(page) || [])[1] ||
    (/id="downloadButton"[^>]*aria-label="Download file ([^"]+)"/i.exec(page) || [])[1] ||
    'mediafire-file';
  if (!direct) return { ok: false, error: 'الملف مش متاح للتنزيل (ممكن يكون اتمسح أو اللينك غلط).' };
  // لينك التنزيل نفسه كمان لازم يكون على ميديافاير —
  // الصفحة يتيمه تقدر تحط أي لينك، وده كان ممكن يودّينا على عنوان داخلي
  const directUrl = String(direct[1]).replace(/&amp;/g, '&');
  if (!isHostAllowed(directUrl, ['mediafire.com'])) {
    return { ok: false, error: 'الملف مش متاح للتنزيل (لينك التنزيل مش على ميديافاير).' };
  }

  try {
    const fileRes = await fetchUrl(directUrl);
    const buffer = await toBuffer(fileRes);
    return { ok: true, buffer, fileName: String(fileName).trim().slice(0, 80) };
  } catch (err) {
    return { ok: false, error: `التنزيل وقف: ${err.message}` };
  }
}

module.exports = { downloadMediafire, MAX_BYTES };
