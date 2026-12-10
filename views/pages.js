'use strict';

const { PLANS } = require('../lib/plans');

const ICONS = {
  key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="15" r="3.2"/><path d="M10.4 12.6L19 4M15.4 4H19v3.6"/></svg>',
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="4" width="6.5" height="6.5" rx="1.4"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.4"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.4"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.4"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20 12.5c0 3.6-3.6 6.5-8 6.5a9.6 9.6 0 01-2.7-.4L4 20l1.3-3.2A6.3 6.3 0 014 12.5C4 8.9 7.6 6 12 6s8 2.9 8 6.5z"/></svg>',
  server: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3.5" y="4.5" width="17" height="6" rx="1.8"/><rect x="3.5" y="13.5" width="17" height="6" rx="1.8"/><path d="M7 7.5h.01M7 16.5h.01"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 3.5l7 2.6v5.2c0 4.3-3 7.4-7 9.2-4-1.8-7-4.9-7-9.2V6.1l7-2.6z"/><path d="M9 12l2.2 2.2L15.4 10"/></svg>',
  layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 3.5l8 4.2-8 4.2-8-4.2 8-4.2z"/><path d="M4 12.4l8 4.2 8-4.2"/><path d="M4 16.8l8 4.2 8-4.2"/></svg>',
};

// الرسالة اللي بتتكتب جاهزة في واتساب لما يضغط زرار الخطة المدفوعة
const PLAN_WA_MSG = 'عايز أشترك في الخطة المدفوعة';

function planCard(plan, { compact = false, user = null, wa = '' } = {}) {
  const isPaid = plan.id !== 'free';
  const price = plan.price === null ? '<span class="price-soon">يُعلن قريبًا</span>' : `${plan.price}<span class="cur">${plan.currency}</span>`;
  // لينك واتساب برقم صاحب المنصة والرسالة متشفّرة — مفيش أي طلب للسيرفر
  const waLink = `https://wa.me/${wa}?text=${encodeURIComponent(PLAN_WA_MSG)}`;

  // اللي مشترك بالفعل (مدفوعة أو غير محدودة) مش محتاج لينك واتساب ولا تسجيل
  const subscribed = isPaid && !!user && (user.plan === 'paid' || user.plan === 'unlimited');

  // الزرار بيفرق لو إنت داخل: مفيش تسجيل تاني ولا رجوع لصفحة الدخول
  const cta = compact
    ? `<a class="btn ${isPaid ? 'btn-ghost' : 'btn-primary'} btn-block" href="/plans">${isPaid ? 'تفاصيل الخطة' : 'ابدأ الآن'}</a>`
    : isPaid
      ? subscribed
        ? `<button class="btn btn-ghost btn-block" type="button" disabled>مشترك</button>`
        : `<a class="btn btn-ghost btn-block" href="${waLink}" target="_blank" rel="noopener">اشترك على واتساب</a>`
      : user
        ? `<a class="btn btn-primary btn-block" href="/pair">اربط رقمك</a>`
        : `<a class="btn btn-primary btn-block" href="/signup">ابدأ مجانًا</a>`;
  return `<article class="plan-card${isPaid ? ' plan-card--accent' : ''}">
    <div class="plan-top">
      <span class="plan-name">${plan.name}</span>
      ${isPaid ? '<span class="tag mono">قيد التفعيل</span>' : '<span class="tag tag--live mono">متاحة الآن</span>'}
    </div>
    <p class="plan-tagline">${plan.tagline}</p>
    <p class="plan-price">${price}<span class="per">/ ${isPaid ? 'شهر' : 'للأبد'}</span></p>
    <ul class="plan-list">
      ${plan.features.map((f) => `<li>${f}</li>`).join('')}
    </ul>
    ${cta}
  </article>`;
}

function home({ user }) {
  return `
<section class="hero">
  <div class="wrap hero-grid">
    <div class="hero-copy" data-reveal>
      <span class="eyebrow">منصة حَيدرة</span>
      <h1>اربط رقمك بالبوت<br>في أقل من <span class="hl">دقيقة</span>.</h1>
      <p class="lede">أدخل رقم واتساب، خُد كود اقتران من المتصفح، وأدخله من التطبيق. من غير QR، ومن غير برامج وسيطة، ومن غير ما تسيب جهازك شغّال.</p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="${user ? '/pair' : '/signup'}">${user ? 'اربط رقمك الآن' : 'ابدأ مجانًا'}</a>
        <a class="btn btn-ghost" href="/plans">شوف الخطط</a>
      </div>
      <p class="micro">الخطة المجانية تشمل رقمًا واحدًا — من غير بطاقة بنكية.</p>
    </div>

    <div class="hero-visual">
      <div class="stage">
        <div class="stage-glow" aria-hidden="true"></div>
        <svg class="stage-rings" viewBox="0 0 520 520" aria-hidden="true">
          <circle cx="260" cy="260" r="248"></circle>
          <circle cx="260" cy="260" r="198"></circle>
          <circle cx="260" cy="260" r="152" class="dashed"></circle>
        </svg>

        <div class="device">
          <div class="device-notch"></div>
          <div class="device-screen">
            <div class="device-head">
              <span class="device-avatar">ح</span>
              <span class="device-name">حَيدرة<span class="device-sub mono">HAYDRA BOT</span></span>
              <span class="device-live mono">متصل</span>
            </div>
            <div class="chat">
              <div class="bubble bubble--bot">أهلًا، أنا حَيدرة.</div>
              <div class="bubble bubble--bot">اكتب <span class="mono">.menu</span> تشوف الأوامر.</div>
              <div class="bubble bubble--user mono">.menu</div>
              <div class="bubble bubble--bot bubble--list">
                <span class="cmd-row"><b class="mono">.menu</b>كل الأوامر</span>
                <span class="cmd-row"><b class="mono">.sticker</b>ملصقات</span>
                <span class="cmd-row"><b class="mono">.ai</b>مساعد ذكي</span>
              </div>
              <div class="typing"><i></i><i></i><i></i></div>
            </div>
          </div>
        </div>

        <div class="pair-card">
          <div class="pair-card-top">
            <span class="mono">PAIRING CODE</span>
            <span class="pair-status"><i></i>بانتظار التأكيد</span>
          </div>
          <div class="code-cells" data-typing-code="H7K2-9QF4"></div>
          <div class="pair-card-foot">
            <span>ينتهي بعد <b class="mono">01:58</b></span>
            <span class="mono" dir="ltr">+20 101 234 5678</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>

<section class="strip">
  <div class="wrap strip-inner">
    <span class="strip-item mono">بدون QR</span>
    <span class="strip-item mono">بدون تطبيقات وسيطة</span>
    <span class="strip-item mono">جلسات معزولة لكل رقم</span>
    <span class="strip-item mono">يعمل على سيرفرك</span>
  </div>
</section>

<section class="section" id="how">
  <div class="wrap">
    <div class="section-head" data-reveal>
      <span class="eyebrow">01 — الطريقة</span>
      <h2>ثلاث خطوات، ورقمك شغّال.</h2>
    </div>
    <div class="steps" data-reveal>
      <article class="step">
        <span class="step-num mono">01</span>
        <h3>أنشئ حسابك وفعّل بريدك</h3>
        <p>الاسم والبريد وكلمة سر. بنبعت رابط تفعيل، ومش هتقدر تربط رقم قبل ما تفتحه.</p>
      </article>
      <article class="step">
        <span class="step-num mono">02</span>
        <h3>اطلب كود الاقتران</h3>
        <p>من لوحة التحكم اكتب رقمك بالصيغة الدولية، والمنصة تطلب الكود وتظهره لك على الشاشة.</p>
      </article>
      <article class="step">
        <span class="step-num mono">03</span>
        <h3>أدخله من واتساب</h3>
        <p>الإعدادات ← الأجهزة المرتبطة ← ربط برقم الهاتف. الكود صالح دقيقتين ونص، وبعدها الجلسة تظهر متصلة.</p>
      </article>
    </div>
  </div>
</section>

<section class="section section--alt" id="features">
  <div class="wrap">
    <div class="section-head" data-reveal>
      <span class="eyebrow">02 — المزايا</span>
      <h2>مبنية للاستخدام اليومي، مش للعرض.</h2>
    </div>
    <div class="features" data-reveal>
      <article class="feature">
        <span class="feature-icon">${ICONS.key}</span>
        <h3>كود اقتران بدل QR</h3>
        <p>مش محتاج شاشة تانية ولا ماسح. الكود بيظهر على شاشتك وتكتبه في واتساب.</p>
      </article>
      <article class="feature">
        <span class="feature-icon">${ICONS.grid}</span>
        <h3>لوحة تحكم للجلسات</h3>
        <p>كل رقم وحالته في مكان واحد: متصل، بانتظار الكود، أو متوقف — مع إمكانية الفصل في أي وقت.</p>
      </article>
      <article class="feature">
        <span class="feature-icon">${ICONS.chat}</span>
        <h3>أوامر عربية</h3>
        <p>البوت بيفهم أوامر مكتوبة بالعربي، وكل أمر في ملف لوحده عشان تضيف بسهولة.</p>
      </article>
      <article class="feature">
        <span class="feature-icon">${ICONS.server}</span>
        <h3>تشغيل محلي بالكامل</h3>
        <p>مفيش أي API خارجي. الحسابات في SQLite، والبريد عبر SMTP بتاعك، والجلسات على سيرفرك.</p>
      </article>
      <article class="feature">
        <span class="feature-icon">${ICONS.layers}</span>
        <h3>حدود واضحة للخطة</h3>
        <p>رقم واحد في الخطة المجانية، وأرقام غير محدودة في الخطة المدفوعة. الحدود مطبقة في السيرفر مش في الواجهة بس.</p>
      </article>
      <article class="feature">
        <span class="feature-icon">${ICONS.shield}</span>
        <h3>جلسات معزولة</h3>
        <p>كل رقم له ملف اعتماد منفصل، ومفيش أي جلسة تقدر تقرأ بيانات جلسة تانية.</p>
      </article>
    </div>
  </div>
</section>

<section class="section" id="plans-teaser">
  <div class="wrap">
    <div class="section-head section-head--split" data-reveal>
      <div>
        <span class="eyebrow">03 — الخطط</span>
        <h2>تبدأ برقم واحد. تكبر لما تحتاج.</h2>
      </div>
      <a class="link-arrow" href="/plans">مقارنة كاملة ←</a>
    </div>
    <div class="plan-grid" data-reveal>
      ${planCard(PLANS.free, { compact: true })}
      ${planCard(PLANS.unlimited, { compact: true })}
    </div>
  </div>
</section>

<section class="cta-band">
  <div class="wrap cta-inner" data-reveal>
    <div>
      <h2>رقمك على بعد خطوة.</h2>
      <p>سجّل، فعّل بريدك، واطلب أول كود اقتران.</p>
    </div>
    <a class="btn btn-primary" href="${user ? '/pair' : '/signup'}">${user ? 'ربط رقم جديد' : 'إنشاء حساب مجاني'}</a>
  </div>
</section>`;
}

/**
 * بلوك الدفع اليدوي في صفحة الخطط: السعر لو متظبط، وزرار واتساب واحد.
 * مفيش أي رقم دفع بيظهر في الصفحة — البيانات بتتبعت في الشات.
 * لو رقم الواتساب مش متظبط بنرجع لملاحظة الإدارة اليدوية.
 */
function payBox(pay) {
  const notice = `<div class="wrap">
    <p class="notice">الدفع الإلكتروني غير مفعّل بعد. تفعيل الخطة غير المحدودة يتم يدويًا من إدارة المنصة، وأي حساب جديد يبدأ على الخطة المجانية.</p>
  </div>`;
  if (!pay || !pay.whatsapp) return notice;

  const price = pay.price
    ? `<div class="pay-row">
        <span class="pay-label">السعر</span>
        <span class="pay-value mono" dir="ltr">${pay.price}</span>
        <span class="pay-cur">ج.م</span>
      </div>`
    : '';

  return `<div class="wrap">
    <div class="panel panel--form pay-box" data-reveal>
      <span class="eyebrow">الدفع اليدوي</span>
      <h2 class="pay-title">تفعيل الخطة المدفوعة</h2>
      ${price}
      <p class="pay-line">كلّمنا على واتساب وهنبعتلك بيانات الدفع، وأول ما تحوّل بنفعّل الخطة على حسابك.</p>
      <a class="btn btn-primary btn-block" href="https://wa.me/${pay.whatsapp}" target="_blank" rel="noopener">كلّمنا على واتساب</a>
    </div>
  </div>`;
}

function plans({ user, pay }) {
  const rows = [
    ['عدد الأرقام', 'رقم واحد', 'غير محدود'],
    ['كود اقتران من المتصفح', 'متاح', 'متاح'],
    ['لوحة تحكم الجلسات', 'متاح', 'متاح'],
    ['الأوامر الأساسية', 'متاح', 'متاح'],
    ['كل أوامر البوت', '—', 'متاح'],
    ['جلسات متعددة في نفس الوقت', '—', 'متاح'],
    ['أولوية في الدعم', '—', 'متاح'],
  ];
  return `
<section class="page-head">
  <div class="wrap">
    <span class="eyebrow">الخطط</span>
    <h1>خطط واضحة. بدون مفاجآت.</h1>
    <p class="lede" style="max-width:56ch">تبدأ مجانًا برقم واحد، وتنتقل للخطة غير المحدودة لما تحتاج أرقامًا أكتر.</p>
  </div>
</section>

<section class="section section--tight">
  <div class="wrap plan-grid">
    ${planCard(PLANS.free, { user })}
    ${planCard(PLANS.unlimited, { user, wa: (pay && pay.whatsapp) || '201203682703' })}
  </div>
  ${payBox(pay)}
</section>

<section class="section">
  <div class="wrap">
    <div class="section-head">
      <span class="eyebrow">المقارنة</span>
      <h2>إيه اللي بتاخده في كل خطة</h2>
    </div>
    <div class="table-wrap">
      <table class="compare">
        <thead>
          <tr><th>الميزة</th><th>المجانية</th><th>غير المحدودة</th></tr>
        </thead>
        <tbody>
          ${rows.map(([f, a, b]) => `<tr><td>${f}</td><td class="${a === '—' ? 'muted' : ''}">${a}</td><td class="${b === '—' ? 'muted' : ''}">${b}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
  </div>
</section>

<section class="section section--alt">
  <div class="wrap narrow">
    <div class="section-head">
      <span class="eyebrow">أسئلة متكررة</span>
      <h2>قبل ما تبدأ</h2>
    </div>
    <div class="faq">
      <details>
        <summary>هل الربط بيوقف واتساب على تليفوني؟</summary>
        <p>لا. الجهاز المرتبط بيشتغل جنب التطبيق الأساسي زي واتساب ويب بالظبط، وتقدر تفصله من التطبيق أو من لوحة التحكم في أي وقت.</p>
      </details>
      <details>
        <summary>الكود مش بيتقبل، أعمل إيه؟</summary>
        <p>الكود بيبقى صالح دقيقتين ونص. اطلب كود جديد من صفحة الربط، وتأكد إن الرقم مكتوب بالصيغة الدولية من غير علامة + ولا مسافات.</p>
      </details>
      <details>
        <summary>هل المنصة بتخزن رسائلي؟</summary>
        <p>المنصة بتحتفظ بملفات اعتماد الجلسة على سيرفرك عشان الاتصال يفضل شغّال. مفيش أي بيانات بتتبعت لخدمة خارجية.</p>
      </details>
      <details>
        <summary>إزاي أرقّي للخطة غير المحدودة؟</summary>
        <p>الدفع الإلكتروني لسه مش مفعّل. ابعت طلب الترقية من صفحة الدعم، والتفعيل بيتم يدويًا على حسابك.</p>
      </details>
    </div>
  </div>
</section>

<section class="cta-band">
  <div class="wrap cta-inner" data-reveal>
    <div>
      <h2>ابدأ بالمجانية.</h2>
      <p>رقم واحد، وكل اللي تحتاجه للبداية.</p>
    </div>
    <a class="btn btn-primary" href="${user ? '/pair' : '/signup'}">${user ? 'اربط رقمك' : 'إنشاء حساب'}</a>
  </div>
</section>`;
}

const DIAL_CODES = [
  ['20', 'مصر'],
  ['966', 'السعودية'],
  ['971', 'الإمارات'],
  ['965', 'الكويت'],
  ['974', 'قطر'],
  ['973', 'البحرين'],
  ['968', 'عمان'],
  ['962', 'الأردن'],
  ['964', 'العراق'],
  ['218', 'ليبيا'],
  ['249', 'السودان'],
  ['967', 'اليمن'],
  ['212', 'المغرب'],
  ['213', 'الجزائر'],
  ['216', 'تونس'],
];

function pair({ user, mock, usage }) {
  if (!user) {
    return `
<section class="page-head">
  <div class="wrap">
    <span class="eyebrow">ربط رقم</span>
    <h1>سجّل دخول الأول.</h1>
    <p class="lede">صفحة الربط مرتبطة بحسابك عشان الجلسة تتحفظ باسمك وتقدر تديرها بعدين.</p>
    <div class="hero-actions">
      <a class="btn btn-primary" href="/login?next=/pair">تسجيل الدخول</a>
      <a class="btn btn-ghost" href="/signup">إنشاء حساب</a>
    </div>
  </div>
</section>`;
  }

  const used = usage ? usage.used : 0;
  const limit = usage && usage.limit === Infinity ? '∞' : String(usage ? usage.limit : 1);
  const planName = usage ? usage.planName : 'المجانية';

  return `
<section class="page-head page-head--tight">
  <div class="wrap">
    <span class="eyebrow">ربط رقم</span>
    <h1>اطلب كود الاقتران.</h1>
    <p class="lede">ثلاث خطوات: رقمك، الكود، والتأكيد. الكود بيظهر هنا وتكتبه في تطبيق واتساب على تليفونك.</p>
  </div>
</section>

<section class="section section--tight">
  <div class="wrap pair-grid">
    <div class="panel panel--form" data-reveal>
      <ol class="stepper" id="stepper">
        <li class="is-active" data-step="1"><span class="step-dot mono">1</span><span>الرقم</span></li>
        <li data-step="2"><span class="step-dot mono">2</span><span>الكود</span></li>
        <li data-step="3"><span class="step-dot mono">3</span><span>التأكيد</span></li>
      </ol>

      <form id="pair-form" novalidate>
        <div class="field">
          <label for="phone">رقم واتساب</label>
          <div class="phone-row">
            <select id="dial" class="input select" aria-label="كود الدولة">
              ${DIAL_CODES.map(([code, name]) => `<option value="${code}"${code === '20' ? ' selected' : ''}>${name} +${code}</option>`).join('')}
            </select>
            <input id="phone" name="phone" class="input mono" inputmode="numeric" autocomplete="tel"
                   placeholder="1012345678" dir="ltr" required>
          </div>
          <p class="hint">من غير 0 في الأول ومن غير مسافات. مثال لمصر: 1012345678</p>
        </div>

        <div class="field">
          <label for="label">اسم الجلسة</label>
          <input id="label" name="label" class="input" placeholder="رقمي الأساسي" maxlength="40" value="رقمي الأساسي">
          <p class="hint">اسم بسيط يفرّق بين أرقامك في لوحة التحكم.</p>
        </div>

        <button class="btn btn-primary btn-block" type="submit" id="pair-submit">اطلب الكود</button>
        <p class="form-error" id="pair-error" hidden></p>
      </form>

      <div class="code-step" id="code-step" hidden>
        <div class="code-head">
          <div class="ring">
            <svg viewBox="0 0 60 60" aria-hidden="true">
              <circle class="ring-track" cx="30" cy="30" r="26"></circle>
              <circle class="ring-value" id="ring-value" cx="30" cy="30" r="26"></circle>
            </svg>
            <span class="ring-time mono" id="ring-time">02:00</span>
          </div>
          <div class="code-head-text">
            <span class="code-label">كود الاقتران</span>
            <p class="code-summary" id="code-summary"></p>
          </div>
        </div>

        <div class="code-cells code-cells--lg" id="code-cells"></div>

        <div class="code-actions">
          <button class="btn btn-primary btn-sm" type="button" id="copy-code">نسخ الكود</button>
          <button class="btn btn-ghost btn-sm" type="button" id="pair-again">كود جديد</button>
          <button class="btn btn-ghost btn-sm" type="button" id="change-number">تغيير الرقم</button>
        </div>

        <div class="pair-wait" id="pair-wait">
          <span class="wait-dots"><i></i><i></i><i></i></span>
          <span>بنستنى تأكيد الربط من واتساب…</span>
        </div>

        <p class="code-status" id="code-status">افتح واتساب: الإعدادات ← الأجهزة المرتبطة ← ربط برقم الهاتف.</p>
      </div>

      <div class="done-step" id="done-step" hidden>
        <span class="done-icon">✓</span>
        <h2>الرقم اتصل.</h2>
        <p class="done-text" id="done-text"></p>
        <div class="code-actions">
          <a class="btn btn-primary btn-sm" href="/dashboard">لوحة التحكم</a>
          <button class="btn btn-ghost btn-sm" type="button" id="pair-another">ربط رقم آخر</button>
        </div>
      </div>
    </div>

    <aside class="panel panel--side" data-reveal>
      <div class="usage">
        <span class="usage-label mono">خطتك</span>
        <span class="usage-value">${planName}</span>
        <span class="usage-count mono">${used} من ${limit}</span>
      </div>

      <h2 class="side-title">قبل ما تبدأ</h2>
      <ol class="side-steps">
        <li>افتح واتساب على التليفون اللي عليه الرقم.</li>
        <li>الإعدادات ← الأجهزة المرتبطة ← ربط جهاز.</li>
        <li>اختار «ربط برقم الهاتف» واكتب الكود اللي ظهر هنا.</li>
      </ol>

      <div class="side-note">
        <span class="side-note-label mono">ملاحظة</span>
        <p>الكود صالح دقيقتين ونص، وبيتحدّث تلقائيًا لما الجلسة تتصل.</p>
      </div>

      ${mock ? '<div class="side-note side-note--warn"><span class="side-note-label mono">وضع تجريبي</span><p>مكتبة واتساب غير متصلة على هذا السيرفر، فالأكواد هنا وهمية للعرض فقط.</p></div>' : ''}

      <a class="link-arrow" href="/dashboard">رجوع للوحة التحكم ←</a>
    </aside>
  </div>
</section>`;
}

function statusLabel(status) {
  const map = {
    pending: ['بانتظار الكود', 'pending'],
    linked: ['متصل', 'live'],
    disconnected: ['متوقف', 'off'],
    removed: ['مفصول', 'off'],
  };
  const [label, kind] = map[status] || ['غير معروف', 'off'];
  return `<span class="status status--${kind}"><i></i>${label}</span>`;
}


function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function clockOf(ts) {
  if (!ts) return '';
  const d = new Date(Number(ts));
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function seenLabel(session, liveRow) {
  if (session.status === 'linked') {
    return liveRow && liveRow.at ? `آخر نبضة ${clockOf(liveRow.at)}` : 'من غير نبضة';
  }
  if (session.status === 'pending') return 'الكود صالح دقيقتين ونص';
  return new Date(session.created_at).toISOString().slice(0, 10);
}

function liveBadge(status, liveRow, id) {
  if (status === 'removed') return '<span class="status status--off"><i></i>مفصول</span>';
  if (status === 'pending') return '<span class="status status--pending"><i></i>بانتظار الكود</span>';
  const row = liveRow || { connected: false, reason: 'مفيش نبضة من البوت' };
  if (row.connected) {
    return `<span class="status status--live" data-live-id="${id}" data-live-status="${status}" title="آخر نبضة ${clockOf(row.at)}"><i></i>متصل الآن</span>`;
  }
  const why = row.reason ? esc(row.reason) : 'مفيش نبضة';
  return `<span class="status status--off" data-live-id="${id}" data-live-status="${status}" title="${why}"><i></i>غير متصل</span>`;
}

function commandsPage({ groups, prefix }) {
  const total = groups.reduce((n, g) => n + g.commands.length, 0);

  const cards = groups.map((group) => `
      <div class="cmd-group">
        <div class="cmd-group-head">
          <h2>${esc(group.category)}</h2>
          <span class="cmd-count mono">${group.commands.length}</span>
        </div>
        <div class="cmd-grid">
          ${group.commands.map((cmd) => `
            <article class="cmd-card" data-reveal>
              <div class="cmd-top">
                <span class="cmd-name mono" dir="ltr">${esc(prefix)}${esc(cmd.name)}</span>
                ${cmd.aliases.length ? `<div class="cmd-chips">${cmd.aliases.map((a) => `<span class="chip mono" dir="ltr">${esc(prefix)}${esc(a)}</span>`).join('')}</div>` : ''}
              </div>
              <p class="cmd-desc">${esc(cmd.description)}</p>
              ${cmd.detail ? `<p class="cmd-detail">${esc(cmd.detail)}</p>` : ''}
              <div class="cmd-usage">
                <span class="cmd-label mono">الاستخدام</span>
                <code class="mono" dir="ltr">${esc(cmd.usage)}</code>
              </div>
              ${cmd.examples.length ? `
              <div class="cmd-examples">
                <span class="cmd-label mono">أمثلة</span>
                <div class="cmd-chips">${cmd.examples.map((ex) => `<span class="chip mono" dir="ltr">${esc(ex)}</span>`).join('')}</div>
              </div>` : ''}
            </article>`).join('')}
        </div>
      </div>`).join('');

  return `
<section class="page-head page-head--tight">
  <div class="wrap">
    <span class="eyebrow">الأوامر</span>
    <h1>كل أوامر البوت.</h1>
    <p class="lede">${total} أوامر، والقائمة دي بتتقرا من ملفات <span class="mono">bot/commands</span> نفسها اللي البوت بيشغّلها، فأي أمر جديد بيظهر هنا لوحده.</p>
  </div>
</section>

<section class="section section--tight">
  <div class="wrap">
    <div class="panel cmd-legend" data-reveal>
      <div class="cmd-legend-item">
        <span class="cmd-label mono">البادئة</span>
        <span class="cmd-legend-value mono" dir="ltr">${esc(prefix)}</span>
        <p>كل أمر بيبدأ بالبادئة. تقدر تغيّرها من <span class="mono">BOT_PREFIX</span> في ملف <span class="mono">.env</span>.</p>
      </div>
      <div class="cmd-legend-item">
        <span class="cmd-label mono">الشكل</span>
        <span class="cmd-legend-value mono" dir="ltr">${esc(prefix)}command [args]</span>
        <p>الأمر والبادئة مش حساسين لحالة الحروف، والأسماء العربية شغالة زي الإنجليزية.</p>
      </div>
      <div class="cmd-legend-item">
        <span class="cmd-label mono">فين يشتغل</span>
        <span class="cmd-legend-value">في أي محادثة</span>
        <p>في الشات الخاص أو الجروب، طالما الرقم مربوط من المنصة والبوت شغال على السيرفر.</p>
      </div>
    </div>

    ${cards}

  </div>
</section>`;
}

function adminPage({ me, users, counts, sessions, plans, live = {}, planCounts = [], errors = [], errorCount = 0, botPulse = false }) {
  const planClass = (plan) => (plan === 'unlimited' ? 'status--live' : plan === 'paid' ? 'status--pending' : 'status--off');
  const planName = (plan) => {
    const found = plans.find((p) => p.id === plan);
    return found ? found.name : plan;
  };

  const planButtons = (u) =>
    plans
      .map((p) => {
        const active = u.plan === p.id;
        return `<button class="btn btn-xs ${active ? 'btn-primary' : 'btn-ghost'}"
                  data-plan-user="${u.id}" data-plan="${esc(p.id)}" data-plan-label="${esc(p.name)}"
                  ${active ? 'disabled' : ''}>${esc(p.name)}</button>`;
      })
      .join(' ');

  const rows = users.map((u) => {
    const isMe = u.id === me.id;
    return `<tr data-user-row="${u.id}">
      <td>
        <span class="admin-name">${esc(u.name)}${isMe ? ' <span class="tag mono">أنت</span>' : ''}${
          u.is_admin ? ' <span class="tag mono">أدمن</span>' : ''
        }</span>
        <span class="admin-email mono" dir="ltr">${esc(u.email)}</span>
      </td>
      <td><span class="status ${planClass(u.plan)}"><i></i>${esc(planName(u.plan))}</span></td>
      <td class="mono">${u.session_count}${u.linked_count ? ` <span class="admin-linked">(${u.linked_count} متصل)</span>` : ''}</td>
      <td>${u.email_verified ? '<span class="admin-ok">مفعّل</span>' : '<span class="admin-no">غير مفعّل</span>'}</td>
      <td class="mono" dir="ltr">${new Date(u.created_at).toISOString().slice(0, 10)}</td>
      <td class="admin-action">
        ${planButtons(u)}
        <button class="btn btn-xs btn-ghost ${u.is_admin ? 'danger' : ''}"
                data-admin-user="${u.id}" data-admin="${u.is_admin ? '0' : '1'}"
                ${isMe ? 'disabled title="مش ممكن تشيل الأدمن من حسابك"' : ''}>
          ${u.is_admin ? 'شيل الأدمن' : 'خليه أدمن'}
        </button>
        <button class="btn btn-xs btn-ghost danger"
                data-user-delete="${u.id}" data-user-email="${esc(u.email)}" data-user-sessions="${u.session_count}"
                ${isMe ? 'disabled title="مش ممكن تحذف حسابك"' : ''}>
          حذف
        </button>
      </td>
    </tr>`;
  }).join('');

  const statusBadge = (status) => {
    if (status === 'linked') return '<span class="status status--live"><i></i>مربوط</span>';
    if (status === 'pending') return '<span class="status status--pending"><i></i>مستني الكود</span>';
    return '<span class="status status--off"><i></i>مفصول</span>';
  };

  const sessionRows = sessions.length
    ? sessions
        .map(
          (s) => `<tr data-session-row="${esc(s.id)}">
        <td>
          <span class="admin-name mono" dir="ltr">+${esc(s.phone)}</span>
          <span class="admin-email">${esc(s.label)}</span>
        </td>
        <td><span class="admin-email mono" dir="ltr">${esc(s.user_email)}</span></td>
        <td>${statusBadge(s.status)}</td>
        <td>${liveBadge(s.status, live[s.id], s.id)}</td>
        <td class="mono" dir="ltr">${s.linked_at ? new Date(s.linked_at).toISOString().slice(0, 16).replace('T', ' ') : '—'}</td>
        <td class="admin-action">
          <button class="btn btn-xs btn-ghost" data-session-disconnect="${esc(s.id)}">فصل</button>
          <button class="btn btn-xs btn-ghost danger" data-session-delete="${esc(s.id)}">حذف</button>
        </td>
      </tr>`
        )
        .join('')
    : `<tr><td colspan="6"><span class="admin-no">مفيش أرقام على المنصة دلوقتي.</span></td></tr>`;

  // الحسابات اللي لسه ما فعّلتش بريدها: دي الطلبات المعلّقة في المنصة
  const pending = users.filter((u) => !u.email_verified);
  const pendingRows = pending.length
    ? pending
        .map(
          (u) => `<tr>
        <td><span class="admin-name">${esc(u.name)}</span><span class="admin-email mono" dir="ltr">${esc(u.email)}</span></td>
        <td class="mono" dir="ltr">${new Date(u.created_at).toISOString().slice(0, 16).replace('T', ' ')}</td>
        <td><span class="admin-no">مستني تفعيل البريد</span></td>
      </tr>`
        )
        .join('')
    : `<tr><td colspan="3"><span class="admin-ok">مفيش طلبات معلّقة.</span></td></tr>`;

  const errorRows = errors.length
    ? errors
        .map(
          (e) => `<li class="admin-error">
        <div class="admin-error-top">
          <span class="mono" dir="ltr">${esc(e.where)}</span>
          <span class="mono" dir="ltr">${new Date(e.at).toISOString().slice(0, 16).replace('T', ' ')}</span>
        </div>
        <p class="admin-error-msg mono" dir="ltr">${esc(e.msg)}</p>
      </li>`
        )
        .join('')
    : `<li class="admin-errors-empty">مفيش أخطاء متسجلة من آخر تشغيل للسيرفر.</li>`;

  return `
<section class="page-head page-head--tight">
  <div class="wrap">
    <span class="eyebrow">الإدارة</span>
    <h1>لوحة الإدارة.</h1>
    <p class="lede">كل الحسابات والأرقام في مكان واحد. الحماية على السيرفر: أي حساب مش أدمن بياخد 404 ومش بيشوف الصفحة أصلًا.</p>
  </div>
</section>

<section class="section section--tight">
  <div class="wrap">
    <div class="stats">
      <div class="stat"><span class="stat-label mono">المستخدمون</span><span class="stat-value mono">${counts.users}</span></div>
      <div class="stat"><span class="stat-label mono">الأرقام</span><span class="stat-value mono">${counts.sessions}</span></div>
      <div class="stat"><span class="stat-label mono">مربوط</span><span class="stat-value mono">${counts.linked}</span></div>
      <div class="stat"><span class="stat-label mono">أدمن</span><span class="stat-value mono">${counts.admins}</span></div>
      <div class="stat"><span class="stat-label mono">بريد مفعّل</span><span class="stat-value mono">${counts.verified}</span></div>
      <div class="stat"><span class="stat-label mono">مستني تفعيل</span><span class="stat-value mono">${counts.unverified}</span></div>
    </div>

    <p class="admin-note admin-plans">
      توزيع الخطط:
      ${planCounts.map((p) => `<span class="tag mono">${esc(p.name)} ${p.count}</span>`).join(' ')}
    </p>

    <div class="panel panel--list">
      <div class="panel-head">
        <h2>الحسابات</h2>
        <span class="tag mono">${users.length}</span>
      </div>
      <div class="admin-scroll">
        <table class="admin-table">
          <thead>
            <tr>
              <th>المستخدم</th>
              <th>الخطة</th>
              <th>الأرقام</th>
              <th>البريد مفعّل؟</th>
              <th>تاريخ التسجيل</th>
              <th></th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="admin-note">الخطة بتتغير بضغطة، وصفة الأدمن كمان. «حذف» بيمسح الحساب وأرقامه وملفات جلساتها نهائيًا بعد ما تكتب بريده للتأكيد. كل تغيير بيتسجل في <span class="mono">audit_log</span> باسمك إنت.</p>
    </div>

    <div class="panel panel--list">
      <div class="panel-head">
        <h2>الأرقام على المنصة</h2>
        <span class="tag mono">${sessions.length}</span>
      </div>
      ${
        botPulse
          ? ''
          : `<p class="admin-note admin-note--warn">البوت مش بيبعت نبضة دلوقتي (مفيش <span class="mono">status.json</span> حديث في مجلدات الجلسات)، فالحالة الحية مش متاحة. عمود «الاتصال الآن» بيقول «غير متصل» لأن مفيش نبضة توصل، مش لأن الرقم فصل بنفسه. لما البوت يشتغل ويكتب نبضته، الحالة الحقيقية هتظهر هنا لوحدها.</p>`
      }
      <div class="admin-scroll">
        <table class="admin-table">
          <thead>
            <tr>
              <th>الرقم</th>
              <th>صاحب الرقم</th>
              <th>الحالة</th>
              <th>الاتصال الآن</th>
              <th>تاريخ الربط</th>
              <th></th>
            </tr>
          </thead>
          <tbody>${sessionRows}</tbody>
        </table>
      </div>
      <p class="admin-note">«فصل» بيوقف الاتصال ويسيب ملفات الجلسة، و«حذف» بيمسح الملفات والصف نهائيًا. الاتنين بيتسجلوا في <span class="mono">audit_log</span>.</p>
    </div>

    <div class="panel panel--list">
      <div class="panel-head">
        <h2>طلبات لسه ما اتأكدتش</h2>
        <span class="tag mono">${pending.length}</span>
      </div>
      <div class="admin-scroll">
        <table class="admin-table admin-table--narrow">
          <thead>
            <tr>
              <th>المستخدم</th>
              <th>سجّل امتى</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>${pendingRows}</tbody>
        </table>
      </div>
      <p class="admin-note">الحساب بيتعمل أول ما يسجّل، والبريد بيتفعّل لما يفتح اللينك اللي وصله. اللي هنا سجّل ولسه ما فعّلش.</p>
    </div>

    <div class="panel panel--list">
      <div class="panel-head">
        <h2>آخر الأخطاء</h2>
        <span class="tag mono">${errorCount}</span>
      </div>
      <ul class="admin-errors">${errorRows}</ul>
      <p class="admin-note">آخر ${errors.length} خطأ من آخر تشغيل للسيرفر (السجل في الذاكرة، بيبدأ من الأول لو السيرفر اتقفل).</p>
    </div>

    <div class="panel cmd-add" data-reveal>
      <h2>إزاي تضيف أمر جديد للبوت</h2>
      <p>حط ملف في <span class="mono">bot/commands</span> فيه الاسم والوصف والدالة، والبوت وصفحة الأوامر هيشوفوه في أول تشغيل من غير أي تعديل تاني. الصفحة دي للمالك بس، فمش بتظهر للزوار.</p>
      <pre class="code-block" dir="ltr"><code>module.exports = {
  name: 'hello',
  aliases: ['هاي'],
  category: 'أساسي',
  description: 'بيرد بتحية',
  detail: 'شرح أطول بيظهر في صفحة الأوامر',
  usage: '.hello',
  examples: ['.hello'],
  async run({ reply }) {
    reply('أهلًا 👋');
  },
};</code></pre>
    </div>
  </div>
</section>`;
}

function dashboard({ user, sessions, plan, live }) {
  const limit = plan.maxNumbers === Infinity ? '∞' : String(plan.maxNumbers);
  // الجلسات المفصولة ما تظهرش في اللوحة خالص
  const visible = sessions.filter((s) => s.status !== 'removed');
  const used = visible.filter((s) => s.status === 'linked' || s.status === 'pending' || s.linked_at).length;
  const canAdd = used < plan.maxNumbers;

  const rows = visible.length
    ? visible.map((s) => `
        <li class="session">
          <div class="session-main">
            <span class="session-label">${esc(s.label)}</span>
            <span class="session-phone mono" dir="ltr">+${s.phone}</span>
          </div>
          <div class="session-meta">
            ${liveBadge(s.status, live && live[s.id], s.id)}
            <span class="session-seen mono">${seenLabel(s, live && live[s.id])}</span>
          </div>
          <div class="session-actions">
            ${s.status === 'pending' ? '<a class="btn btn-ghost btn-xs" href="/pair">إعادة المحاولة</a>' : ''}
            <button class="btn btn-ghost btn-xs danger" data-remove="${s.id}">فصل</button>
          </div>
        </li>`).join('')
    : `<li class="empty">
         <p>مفيش أرقام مربوطة بعد.</p>
         <a class="btn btn-primary btn-sm" href="/pair">اربط أول رقم</a>
       </li>`;

  return `
<section class="page-head page-head--tight">
  <div class="wrap dash-head">
    <div>
      <span class="eyebrow">لوحة التحكم</span>
      <h1>أهلًا، ${esc(user.name.split(' ')[0])}.</h1>
      <p class="lede">كل أرقامك وحالتها في مكان واحد.</p>
    </div>
    <div class="dash-actions">
      <a class="btn btn-primary" href="/pair" ${canAdd ? '' : 'aria-disabled="true" data-limit="1"'}>+ ربط رقم</a>
      <button class="btn btn-ghost btn-sm" type="button" data-logout>خروج</button>
      <button class="btn btn-ghost btn-sm danger" type="button" data-logout-all>خروج من كل الأجهزة</button>
    </div>
  </div>
</section>

<section class="section section--tight">
  <div class="wrap">
    <div class="stats">
      <div class="stat">
        <span class="stat-label mono">الخطة</span>
        <span class="stat-value">${plan.name}</span>
      </div>
      <div class="stat">
        <span class="stat-label mono">الأرقام المستخدمة</span>
        <span class="stat-value mono">${used} من ${limit}</span>
      </div>
      <div class="stat">
        <span class="stat-label mono">متصل الآن</span>
        <span class="stat-value mono" id="live-count">${visible.filter((s) => s.status === 'linked' && live && live[s.id] && live[s.id].connected).length}</span>
      </div>
      <div class="stat">
        <span class="stat-label mono">البريد</span>
        <span class="stat-value">${user.verified ? 'مفعّل' : 'غير مفعّل'}</span>
        ${user.verified ? '' : '<button class="btn btn-ghost btn-xs" type="button" data-resend>ابعت رابط التفعيل</button>'}
      </div>
    </div>

    <div class="panel panel--list">
      <div class="panel-head">
        <h2>الأرقام</h2>
        ${canAdd ? '' : '<span class="tag mono">وصلت حد الخطة</span>'}
      </div>
      <ul class="sessions">
        ${rows}
      </ul>
    </div>
  </div>
</section>`;
}

function authShell({ title, subtitle, fields, submit, footer, side, mode = 'login' }) {
  return `
<section class="auth">
  <div class="wrap auth-grid">
    <div class="auth-card panel">
      <h1>${title}</h1>
      <p class="auth-sub">${subtitle}</p>
      <form id="auth-form" novalidate data-mode="${mode}">
        ${fields}
        <button class="btn btn-primary btn-block" type="submit">${submit}</button>
        <p class="form-error" id="auth-error" hidden></p>
        <p class="form-ok" id="auth-ok" hidden></p>
      </form>
      <p class="auth-foot">${footer}</p>
    </div>
    <aside class="auth-side">
      ${side}
    </aside>
  </div>
</section>`;
}

function signup() {
  return authShell({
    mode: 'signup',
    title: 'إنشاء حساب',
    subtitle: 'الخطة المجانية تشمل رقمًا واحدًا. البريد لازم يتفعّل قبل الربط.',
    fields: `
      <div class="field"><label for="name">الاسم</label><input id="name" name="name" class="input" autocomplete="name" required></div>
      <div class="field"><label for="email">البريد الإلكتروني</label><input id="email" name="email" class="input mono" type="email" dir="ltr" autocomplete="email" required></div>
      <div class="field"><label for="password">كلمة السر</label><input id="password" name="password" class="input" type="password" autocomplete="new-password" minlength="8" required>
        <p class="hint">٨ أحرف على الأقل.</p></div>
      <div class="field field--check">
        <label for="terms">
          <input id="terms" name="terms" type="checkbox" value="on" required>
          <span>أوافق على <a href="/terms" target="_blank" rel="noopener">شروط الاستخدام</a> وعلى <a href="/privacy" target="_blank" rel="noopener">سياسة الخصوصية</a>.</span>
        </label>
      </div>`,
    submit: 'إنشاء الحساب',
    footer: 'عندك حساب بالفعل؟ <a href="/login">تسجيل الدخول</a>',
    side: `
      <h2>إيه اللي بعد التسجيل؟</h2>
      <ol class="side-steps">
        <li>رابط تفعيل بيوصل بريدك.</li>
        <li>تفعّل البريد وتدخل لوحة التحكم.</li>
        <li>تطلب كود اقتران لأول رقم.</li>
      </ol>`,
  });
}

function login({ next = '/dashboard' }) {
  return authShell({
    mode: 'login',
    title: 'تسجيل الدخول',
    subtitle: 'ادخل ببريدك وكلمة السر اللي سجلت بيهم.',
    fields: `
      <input type="hidden" name="next" value="${esc(next)}">
      <div class="field"><label for="email">البريد الإلكتروني</label><input id="email" name="email" class="input mono" type="email" dir="ltr" autocomplete="email" required></div>
      <div class="field"><label for="password">كلمة السر</label><input id="password" name="password" class="input" type="password" autocomplete="current-password" required></div>`,
    submit: 'دخول',
    footer: 'مفيش حساب؟ <a href="/signup">أنشئ واحد</a> · <a href="/forgot">نسيت كلمة السر؟</a>',
    side: `
      <h2>تذكير سريع</h2>
      <ol class="side-steps">
        <li>الجلسات مرتبطة بحسابك مش بالجهاز.</li>
        <li>تقدر تفصل أي رقم من لوحة التحكم.</li>
        <li>البريد لازم يكون مفعّل عشان تربط رقم.</li>
      </ol>`,
  });
}

function verify({ status, email, token }) {
  const body = {
    confirm: `<h1>تأكيد تفعيل البريد.</h1><p class="lede">اضغط الزرار عشان نفعّل بريدك${email ? ':<br><span class="mono" dir="ltr">' + esc(email) + '</span>' : ''}</p><form method="post" action="/verify?token=${encodeURIComponent(token || '')}"><button class="btn btn-primary" type="submit">فعّل بريدي</button></form><p class="notice">الرابط صالح لمرة واحدة وبينتهي بعد ٢٤ ساعة. فتح الرابط لوحده مش بيفعّل حاجة — لازم الضغط.</p>`,
    ok: `<h1>تم تفعيل بريدك.</h1><p class="lede">تقدر دلوقتي تربط أول رقم من لوحة التحكم.</p><div class="hero-actions"><a class="btn btn-primary" href="/pair">ربط رقم</a><a class="btn btn-ghost" href="/dashboard">لوحة التحكم</a></div>`,
    expired: `<h1>الرابط انتهت صلاحيته.</h1><p class="lede">اطلب رابط تفعيل جديد من لوحة التحكم${email ? ' على ' + esc(email) : ''}.</p><a class="btn btn-primary" href="/dashboard">رجوع للوحة التحكم</a>`,
    invalid: `<h1>رابط غير صالح.</h1><p class="lede">تأكد إنك فتحت الرابط كامل من الرسالة، أو اطلب رابط جديد.</p><a class="btn btn-ghost" href="/login">تسجيل الدخول</a>`,
  }[status] || `<h1>حالة غير معروفة.</h1>`;

  return `<section class="page-head"><div class="wrap">${body}</div></section>`;
}

function forgot() {
  return authShell({
    mode: 'forgot',
    title: 'نسيت كلمة السر؟',
    subtitle: 'اكتب بريدك وهنبعتلك رابط تحدّد منه كلمة سر جديدة.',
    fields: `
      <div class="field"><label for="email">البريد الإلكتروني</label><input id="email" name="email" class="input mono" type="email" dir="ltr" autocomplete="email" required></div>`,
    submit: 'ابعت رابط الاستعادة',
    footer: 'افتكرتها؟ <a href="/login">تسجيل الدخول</a>',
    side: `
      <h2>قبل ما تطلب</h2>
      <ol class="side-steps">
        <li>الرابط بيوصل على بريدك، وصالح ساعة واحدة.</li>
        <li>الرابط بيشتغل مرة واحدة بس.</li>
        <li>لما تغيّر كلمة السر، كل الأجهزة اللي داخلة بتخرج.</li>
      </ol>`,
  });
}

function reset({ status = 'form', token = '' }) {
  if (status !== 'form') {
    return `<section class="page-head"><div class="wrap">
      <h1>الرابط مش صحيح أو انتهت صلاحيته.</h1>
      <p class="lede">اطلب رابط استعادة جديد وهنبعت على بريدك من تاني.</p>
      <a class="btn btn-primary" href="/forgot">اطلب رابط جديد</a>
    </div></section>`;
  }
  return authShell({
    mode: 'reset',
    title: 'كلمة سر جديدة',
    subtitle: 'اكتب كلمة السر الجديدة مرتين. لازم ٨ أحرف على الأقل.',
    fields: `
      <input type="hidden" name="token" value="${esc(token)}">
      <div class="field"><label for="password">كلمة السر الجديدة</label><input id="password" name="password" class="input" type="password" autocomplete="new-password" minlength="8" required></div>
      <div class="field"><label for="password2">تأكيد كلمة السر</label><input id="password2" name="password2" class="input" type="password" autocomplete="new-password" minlength="8" required></div>`,
    submit: 'احفظ كلمة السر',
    footer: '<a href="/login">رجوع لتسجيل الدخول</a>',
    side: `
      <h2>اللي بيحصل بعدها</h2>
      <ol class="side-steps">
        <li>كلمة السر الجديدة بتحل محل القديمة فورًا.</li>
        <li>كل الجلسات المفتوحة على الحساب بتخرج.</li>
        <li>الرابط بيبوظ بعد الاستخدام.</li>
      </ol>`,
  });
}

function notFound() {
  return `<section class="page-head"><div class="wrap">
    <span class="eyebrow mono">404</span>
    <h1>الصفحة مش موجودة.</h1>
    <p class="lede">الرابط اللي فتحته غلط أو الصفحة اتشالت.</p>
    <a class="btn btn-ghost" href="/">الرئيسية</a>
  </div></section>`;
}

module.exports = {
  home,
  plans,
  pair,
  dashboard,
  commands: commandsPage,
  admin: adminPage,
  signup,
  login,
  verify,
  forgot,
  reset,
  notFound,
};
