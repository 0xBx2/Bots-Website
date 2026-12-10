'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const ASSET_CACHE = new Map();

/**
 * بصمة قصيرة من محتوى الملف بتتحط في اللينك (?v=...).
 * عشان لما نعدّل ملف JS أو CSS، المتصفح يجيب النسخة الجديدة لوحده
 * بدل ما يفضل شغال بنسخة قديمة من الكاش لحد ساعة كاملة.
 */
function asset(src) {
  const hit = ASSET_CACHE.get(src);
  if (hit) return hit;
  let out = src;
  try {
    const body = fs.readFileSync(path.join(PUBLIC_DIR, src.replace(/^\//, '')));
    const v = crypto.createHash('sha1').update(body).digest('hex').slice(0, 10);
    out = `${src}?v=${v}`;
  } catch {
    /* الملف مش موجود: نسيبه زي ما هو */
  }
  ASSET_CACHE.set(src, out);
  return out;
}

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

/** رقم الدعم بالصيغة الدولية: 01203682703 → 201203682703 */
function supportDigits(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return `20${digits.slice(1)}`;
  return digits;
}

// رقم الدعم من .env، والافتراضي هو رقم صاحب المنصة
const SUPPORT = supportDigits(process.env.SUPPORT_WHATSAPP || '201203682703');

const WA_ICON = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.18-1.15l-.3-.18-3.11.82.83-3.04-.19-.31a8.19 8.19 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.24-8.24 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.25 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.7-.81-.23-.08-.4-.12-.56.13-.17.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.15-.25-.02-.39.11-.51.11-.11.25-.29.37-.43.13-.15.17-.25.25-.42.08-.17.04-.31-.02-.44-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.42h-.48c-.17 0-.44.06-.67.31-.23.25-.88.86-.88 2.1 0 1.24.9 2.44 1.03 2.6.13.17 1.77 2.7 4.28 3.79.6.26 1.06.41 1.43.53.6.19 1.15.16 1.58.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.14-1.18-.06-.11-.23-.17-.48-.29Z"/></svg>`;

/** لينك الدعم على واتساب برسالة جاهزة */
function supportLink() {
  if (!SUPPORT) return '';
  return `https://wa.me/${SUPPORT}?text=${encodeURIComponent('أهلاً، محتاج مساعدة في منصة حَيدرة')}`;
}

/** زر الدعم العائم — مش بيظهر في صفحات الإدارة */
function supportFab(active) {
  if (!SUPPORT || active === 'admin') return '';
  return `<a class="support-fab" href="${supportLink()}" target="_blank" rel="noopener" aria-label="تواصل مع الدعم على واتساب">
  ${WA_ICON}
  <span>الدعم</span>
</a>`;
}

const NAV = [
  { href: '/', label: 'الرئيسية', key: 'home' },
  { href: '/plans', label: 'الخطط', key: 'plans' },
  { href: '/commands', label: 'الأوامر', key: 'commands' },
  { href: '/dashboard', label: 'لوحة التحكم', key: 'dashboard' },
];

const MARK = `
<svg class="mark" viewBox="0 0 40 40" fill="none" aria-hidden="true">
  <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="10.5" stroke="currentColor" stroke-opacity=".22"/>
  <path d="M11 27.5V12.5" stroke="currentColor" stroke-width="3.4" stroke-linecap="square"/>
  <path d="M29 27.5V12.5" stroke="currentColor" stroke-width="3.4" stroke-linecap="square"/>
  <path d="M11 17.4L29 14.6V22.1L11 24.9V17.4Z" fill="var(--accent)"/>
</svg>`;

function head({ title, description, canonical = '', noindex = false, jsonLd = '' }) {
  // canonical: لينك الصفحة الرسمي (من غير query) — جوجل بيعرف بيه الصفحة الأصلية
  const canonicalTag = canonical ? `\n<link rel="canonical" href="${esc(canonical)}">` : '';
  // صفحات الحساب والأدوات مش للفهرسة
  const robotsTag = noindex ? '\n<meta name="robots" content="noindex,follow">' : '';
  const ldTag = jsonLd ? `\n<script type="application/ld+json">${jsonLd}</script>` : '';
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
${canonicalTag}${robotsTag}${ldTag}
<meta name="theme-color" content="#08090B">
<link rel="icon" type="image/svg+xml" href="/img/favicon.svg">
<link rel="stylesheet" href="${asset('/css/fonts.css')}">
<link rel="stylesheet" href="${asset('/css/app.css')}">
<script src="${asset('/js/boot.js')}"></script>
</head>`;
}

function header({ active, user }) {
  const links = NAV.map(
    (item) =>
      `<a href="${item.href}" class="nav-link${active === item.key ? ' is-active' : ''}">${item.label}</a>`
  ).join('');

  const actions = user
    ? `${user.isAdmin ? '<a class="btn btn-ghost btn-sm" href="/admin">الإدارة</a>' : ''}
       <a class="btn btn-primary btn-sm" href="/pair">ربط رقم</a>
       <a class="account-chip" href="/dashboard" title="${esc(user.name)}">
         <span class="account-initial">${esc(user.name.trim().charAt(0))}</span>
         <span class="account-name">${esc(user.name.split(' ')[0])}</span>
       </a>`
    : `<a class="btn btn-ghost btn-sm" href="/login">تسجيل الدخول</a>
       <a class="btn btn-primary btn-sm" href="/signup">ابدأ مجانًا</a>`;

  return `<header class="site-head">
  <div class="wrap head-inner">
    <a class="brand" href="/">
      ${MARK}
      <span class="brand-text">
        <span class="brand-ar">حَيدرة</span>
        <span class="brand-en mono">HAYDRA</span>
      </span>
    </a>
    <nav class="site-nav">${links}</nav>
    <div class="head-actions">${actions}</div>
  </div>
</header>`;
}

function footer() {
  return `<footer class="site-foot">
  <div class="wrap foot-grid">
    <div class="foot-brand">
      <a class="brand" href="/">
        ${MARK}
        <span class="brand-text">
          <span class="brand-ar">حَيدرة</span>
          <span class="brand-en mono">HAYDRA</span>
        </span>
      </a>
      <p class="foot-note">منصة تربط رقم واتساب بالبوت بكود اقتران من المتصفح، وتدير الجلسات من لوحة واحدة.</p>
    </div>
    <div class="foot-col">
      <h4 class="foot-title">المنصة</h4>
      <a href="/">الرئيسية</a>
      <a href="/plans">الخطط</a>
      <a href="/commands">أوامر البوت</a>
      <a href="/dashboard">لوحة التحكم</a>
    </div>
    <div class="foot-col">
      <h4 class="foot-title">الحساب</h4>
      <a href="/signup">إنشاء حساب</a>
      <a href="/login">تسجيل الدخول</a>
      <a href="/pair">ربط رقم</a>
    </div>
    <div class="foot-col">
      <h4 class="foot-title">المساعدة</h4>
      <a href="${supportLink()}" target="_blank" rel="noopener">كلّم الدعم على واتساب</a>
      <a href="/contact">تواصل معانا</a>
      <a href="/terms">شروط الاستخدام</a>
      <a href="/privacy">سياسة الخصوصية</a>
    </div>
  </div>
  <div class="wrap rights">
    <p class="rights-line"><span class="mono">© 2026 HAYDRA</span> — جميع الحقوق محفوظة. البناء والتطوير: <span class="mono">0xBx2</span></p>
    <p class="rights-sub">هذه المنصة غير مرتبطة رسميًا بـ WhatsApp LLC أو Meta. استخدامك للخدمة يعني موافقتك على مسؤولية الرقم الذي تربطه.</p>
  </div>
</footer>`;
}

/**
 * قالب الصفحة الموحّد.
 */
function layout({ title, description = 'منصة حَيدرة — كود اقتران لرقم واتساب من المتصفح.', active = '', body, user = null, mock = null, scripts = [], canonical = '', noindex = false, jsonLd = '' }) {
  // mock: null = وضع حقيقي، 'env' = WHATSAPP_MOCK=1، 'lib' = المكتبة مش متاحة
  const mockStrip = mock === 'env'
    ? 'وضع تجريبي مفعّل (WHATSAPP_MOCK=1) — أكواد الاقتران وهمية ومش هتوصل بواتساب'
    : mock === 'lib'
      ? 'مكتبة واتساب مش متاحة على السيرفر — أكواد الاقتران وهمية لحد ما تتظبط'
      : '';
  const tags = ['/js/motion.js', '/js/app.js', ...scripts]
    .map((src) => `<script type="module" src="${asset(src)}"></script>`)
    .join('\n');
  return `${head({ title, description, canonical, noindex, jsonLd })}
<body data-page="${active}">
<div class="bg-grid" aria-hidden="true"></div>
${header({ active, user })}
${mockStrip ? `<div class="mock-strip mono">${mockStrip}</div>` : ''}
<main class="site-main">
${body}
</main>
${footer()}
${supportFab(active)}
${tags}
</body>
</html>`;
}

module.exports = { layout, MARK, supportLink };
