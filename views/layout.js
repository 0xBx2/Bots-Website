'use strict';

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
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

function head({ title, description }) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="theme-color" content="#08090B">
<link rel="icon" type="image/svg+xml" href="/img/favicon.svg">
<link rel="stylesheet" href="/css/fonts.css">
<link rel="stylesheet" href="/css/app.css">
<script>document.documentElement.classList.add('js');</script>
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
function layout({ title, description = 'منصة حَيدرة — كود اقتران لرقم واتساب من المتصفح.', active = '', body, user = null, mock = null, scripts = [] }) {
  // mock: null = وضع حقيقي، 'env' = WHATSAPP_MOCK=1، 'lib' = المكتبة مش متاحة
  const mockStrip = mock === 'env'
    ? 'وضع تجريبي مفعّل (WHATSAPP_MOCK=1) — أكواد الاقتران وهمية ومش هتوصل بواتساب'
    : mock === 'lib'
      ? 'مكتبة واتساب مش متاحة على السيرفر — أكواد الاقتران وهمية لحد ما تتظبط'
      : '';
  const tags = ['/js/motion.js', '/js/app.js', ...scripts]
    .map((src) => `<script type="module" src="${src}"></script>`)
    .join('\n');
  return `${head({ title, description })}
<body data-page="${active}">
<div class="bg-grid" aria-hidden="true"></div>
${header({ active, user })}
${mockStrip ? `<div class="mock-strip mono">${mockStrip}</div>` : ''}
<main class="site-main">
${body}
</main>
${footer()}
${tags}
</body>
</html>`;
}

module.exports = { layout, MARK };
