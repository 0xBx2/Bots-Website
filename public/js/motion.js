/**
 * حركة الصفحة: ظهور العناصر عند التمرير، حالة الهيدر، وتأثير خفيف في المشهد.
 * كل حاجة بتتحترم لو المستخدم مفعّل "تقليل الحركة" في نظامه.
 */
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const revealItems = [...document.querySelectorAll('[data-reveal]')];

if (reduce || !('IntersectionObserver' in window)) {
  revealItems.forEach((el) => el.classList.add('is-in'));
} else {
  // ترتيب بسيط: كل عنصر بياخد تأخير حسب موقعه بين إخوته
  revealItems.forEach((el) => {
    const siblings = [...el.parentElement.children].filter((c) => c.hasAttribute('data-reveal'));
    const index = siblings.indexOf(el);
    if (index > 0) el.style.setProperty('--i', String(Math.min(index, 6)));
  });

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      });
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
  );

  revealItems.forEach((el) => io.observe(el));

  // شبكة أمان: أي عنصر بقى فوق حدود الشاشة وما اتكشفش (قفزة لأسفل الصفحة،
  // مرساة، أو متصفح مابيشغّلش الـ observer) بيتكشف غصب عنه.
  const sweep = () => {
    const limit = window.innerHeight + 120;
    revealItems.forEach((el) => {
      if (el.classList.contains('is-in')) return;
      if (el.getBoundingClientRect().top < limit) {
        el.classList.add('is-in');
        io.unobserve(el);
      }
    });
  };
  setTimeout(sweep, 1200);
  setTimeout(sweep, 3000);
  window.addEventListener('hashchange', () => setTimeout(sweep, 60));
  window.addEventListener('beforeprint', () => revealItems.forEach((el) => el.classList.add('is-in')));
}

// الهيدر بيتقلّص ويزود التعتيم بعد أول تمرير
const head = document.querySelector('.site-head');
if (head) {
  const onScroll = () => head.classList.toggle('is-scrolled', window.scrollY > 10);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
}

// حركة خفيفة للمشهد في الصفحة الرئيسية
const stage = document.querySelector('.stage');
if (stage && !reduce) {
  let raf = 0;
  window.addEventListener(
    'scroll',
    () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const offset = Math.min(window.scrollY, 700) * 0.06;
        stage.style.setProperty('--shift', `${offset.toFixed(1)}px`);
      });
    },
    { passive: true }
  );
}
