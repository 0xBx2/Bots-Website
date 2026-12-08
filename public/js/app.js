import { renderCode, toast } from './api.js';

/**
 * يعرض كود الاقتران حرف حرف في الخلايا (تأثير كتابة)، وبيبدأ لما العنصر
 * يظهر في الشاشة.
 */
function typeCode(target, code, { speed = 95, delay = 250 } = {}) {
  const chars = String(code || '').split('');
  target.innerHTML = '';

  const cells = chars.map((ch) => {
    const cell = document.createElement('span');
    cell.className = ch === '-' ? 'cell cell--dash' : 'cell';
    cell.textContent = ch === '-' ? '–' : '';
    cell.dataset.char = ch === '-' ? '' : ch;
    target.appendChild(cell);
    return cell;
  });

  const play = () => {
    let i = 0;
    const tick = () => {
      if (i >= cells.length) return;
      const cell = cells[i];
      if (cell.dataset.char) {
        cell.textContent = cell.dataset.char;
        cell.classList.add('is-typed');
      }
      i += 1;
      setTimeout(tick, speed);
    };
    setTimeout(tick, delay);
  };

  if (!('IntersectionObserver' in window)) {
    cells.forEach((c) => {
      c.textContent = c.dataset.char;
    });
    return;
  }

  play();
}

document.querySelectorAll('[data-typing-code]').forEach((el) => {
  typeCode(el, el.dataset.typingCode);
});

document.querySelectorAll('[data-demo-code]').forEach((el) => {
  renderCode(el, el.dataset.demoCode);
});

// زر نسخ يقرأ الكود من خلايا عنصر تاني
document.querySelectorAll('[data-copy-target]').forEach((button) => {
  button.addEventListener('click', async () => {
    const source = document.querySelector(button.dataset.copyTarget);
    if (!source) return;
    const text = [...source.querySelectorAll('.cell')].map((cell) => cell.dataset.char || '').join('');
    try {
      await navigator.clipboard.writeText(text || source.textContent.trim());
      toast('اتنسخ الكود');
    } catch {
      toast('النسخ مش متاح في المتصفح ده');
    }
  });
});
