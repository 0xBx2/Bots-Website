import { renderCode, toast } from './api.js';

// كود العرض التوضيحي في الصفحة الرئيسية
document.querySelectorAll('[data-demo-code]').forEach((el) => {
  renderCode(el, el.dataset.demoCode);
  const block = el.closest('.code-block');
  if (block) {
    block.style.cursor = 'pointer';
    block.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(el.dataset.demoCode);
        toast('اتنسخ الكود');
      } catch {
        toast('النسخ مش متاح في المتصفح ده');
      }
    });
  }
});
