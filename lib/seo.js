'use strict';

/**
 * كل حاجة ليها علاقة بظهور الموقع في جوجل: أصل الموقع (canonical)، robots.txt،
 * sitemap.xml، وملف تحقق Search Console.
 *
 * الـ sitemap مابيتكتبش بإيد: بيتولّد من راوتر الصفحات نفسه (router.stack) وقت
 * الطلب، فأي صفحة عامة جديدة بتدخل لوحدها من غير ما حد يفتكر يضيفها.
 */

const fs = require('fs');
const path = require('path');

/**
 * صفحات مش للفهرسة: محتاجة حساب، أو صفحات أدوات (دخول، تسجيل، تفعيل، استعادة).
 * دي الوحيدة اللي بنستثنيها من الـ sitemap ومن الفهرسة.
 */
const PRIVATE_PATHS = ['/admin', '/dashboard', '/signup', '/login', '/forgot', '/reset', '/verify'];

/** localhost وأمثاله: مش دومين حقيقي، مينفعش يبقى canonical. */
function isLocal(origin) {
  return !origin || /localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]/i.test(origin);
}

/**
 * أصل الموقع: BASE_URL لو مضبوط على دومين حقيقي، وإلا بنبنيه من الطلب نفسه.
 * نفس فكرة روابط البريد في routes/api.js — الإنتاج لازم فيه BASE_URL حقيقي.
 */
function origin(req) {
  const configured = String(process.env.BASE_URL || '').replace(/\/+$/, '');
  if (configured && !isLocal(configured)) return configured;
  const host = (req && req.get && req.get('host')) || '';
  if (host && !isLocal(host)) {
    const forwarded = String((req.get('x-forwarded-proto') || '')).split(',')[0].trim();
    const proto = forwarded === 'http' ? 'http' : 'https';
    return `${proto}://${host}`;
  }
  return configured || `http://localhost:${process.env.PORT || 3000}`;
}

/** لينك canonical لصفحة: من غير query ومن غير سلاش زيادة في الآخر. */
function canonicalFor(req) {
  let p = String((req && req.path) || '/');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return origin(req) + (p || '/');
}

function normalizePath(p) {
  return p.length > 1 ? p.replace(/\/+$/, '') : '/';
}

/** كل مسارات GET العامة، من راوتر الصفحات نفسه مش من قايمة مكتوبة بإيد. */
function publicPaths(router) {
  const out = [];
  const seen = new Set();
  for (const layer of (router && router.stack) || []) {
    const route = layer && layer.route;
    if (!route || !route.methods || !route.methods.get) continue;
    const p = route.path;
    // مسار ثابت بس: الديناميكي (فيه :param) أو النمط مش بيتحط في sitemap
    if (typeof p !== 'string' || !p.startsWith('/')) continue;
    if (p.includes(':') || p.includes('*') || p.includes('(')) continue;
    const clean = normalizePath(p);
    if (PRIVATE_PATHS.includes(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function xmlEsc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[ch]
  ));
}

function sitemap(router, req) {
  const base = origin(req);
  const urls = publicPaths(router)
    .map((p) => `  <url>\n    <loc>${xmlEsc(base + p)}</loc>\n  </url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function robots(req) {
  const lines = ['User-agent: *', 'Allow: /'];
  for (const p of PRIVATE_PATHS) lines.push(`Disallow: ${p}`);
  lines.push('Disallow: /api/');
  lines.push('');
  lines.push(`Sitemap: ${origin(req)}/sitemap.xml`);
  return lines.join('\n') + '\n';
}

/**
 * مجلد ملفات تحقق Search Console. الملف بيتحط هنا (مش في الريبو) فمش محتاج
 * كوميت ولا إعادة نشر كود: انسخ الملف وخلاص.
 */
function verifyDir() {
  return process.env.SEO_VERIFY_DIR || path.join(__dirname, '..', 'data', 'google-verify');
}

/** محتوى ملف التحقق لو موجود، وإلا null. الاسم بيتفحص قبل أي قراءة من الديسك. */
function verificationFile(name) {
  const file = String(name || '');
  if (!/^google[A-Za-z0-9_-]{6,}\.html$/.test(file)) return null;
  try {
    return fs.readFileSync(path.join(verifyDir(), file), 'utf8');
  } catch {
    return null;
  }
}

module.exports = {
  PRIVATE_PATHS,
  origin,
  canonicalFor,
  publicPaths,
  sitemap,
  robots,
  verifyDir,
  verificationFile,
};
