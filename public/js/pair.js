import { api, renderCode, formatTime, toast } from './api.js';

const form = document.getElementById('pair-form');
if (form) {
  const errorEl = document.getElementById('pair-error');
  const submit = document.getElementById('pair-submit');
  const result = document.getElementById('code-result');
  const cells = document.getElementById('code-cells');
  const timerEl = document.getElementById('code-timer');
  const statusEl = document.getElementById('code-status');
  const againBtn = document.getElementById('pair-again');
  const copyBtn = document.getElementById('copy-code');
  const summary = document.getElementById('code-summary');
  const changeBtn = document.getElementById('change-number');

  let current = null;
  let tick = null;
  let poll = null;

  function stopTimers() {
    if (tick) clearInterval(tick);
    if (poll) clearInterval(poll);
    tick = null;
    poll = null;
  }

  function startCountdown(expiresAt) {
    if (tick) clearInterval(tick);
    const update = () => {
      const left = expiresAt - Date.now();
      timerEl.textContent = left > 0 ? formatTime(left) : '00:00';
      if (left <= 0) {
        clearInterval(tick);
        tick = null;
        statusEl.textContent = 'انتهت صلاحية الكود — اطلب كود جديد.';
      }
    };
    update();
    tick = setInterval(update, 1000);
  }

  function startPolling(id) {
    if (poll) clearInterval(poll);
    poll = setInterval(async () => {
      try {
        const res = await api(`/api/sessions/${id}`);
        if (res.status === 'linked') {
          stopTimers();
          statusEl.textContent = 'تم الربط ✓ الرقم متصل دلوقتي — تقدر تشوفه في لوحة التحكم.';
          statusEl.style.color = 'var(--ok)';
        }
        if (res.status === 'removed' || res.status === 'disconnected') {
          stopTimers();
          statusEl.textContent = 'الجلسة اتقفلت — اطلب كود جديد.';
        }
      } catch {
        /* تجاهل أخطاء الشبكة المؤقتة */
      }
    }, 4000);
  }

  async function requestCode() {
    const data = Object.fromEntries(new FormData(form).entries());
    errorEl.hidden = true;
    submit.disabled = true;
    submit.textContent = 'جاري الطلب…';
    try {
      const res = await api('/api/sessions/pair', { method: 'POST', body: data });
      current = res;
      renderCode(cells, res.code);
      form.hidden = true;
      summary.innerHTML = `الجلسة: ${res.label} — <span dir="ltr">+${res.phone}</span>`;
      result.hidden = false;
      statusEl.style.color = '';
      statusEl.textContent = 'افتح واتساب: الإعدادات ← الأجهزة المرتبطة ← ربط برقم الهاتف.';
      startCountdown(res.expiresAt);
      startPolling(res.id);
      toast(res.mock ? 'كود تجريبي — المكتبة غير متصلة' : 'تم إنشاء كود الاقتران');
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.hidden = false;
    } finally {
      submit.disabled = false;
      submit.textContent = 'اطلب الكود';
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    requestCode();
  });

  againBtn?.addEventListener('click', () => {
    stopTimers();
    requestCode();
  });

  changeBtn?.addEventListener('click', () => {
    stopTimers();
    result.hidden = true;
    form.hidden = false;
    errorEl.hidden = true;
  });

  copyBtn?.addEventListener('click', async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.code);
      toast('اتنسخ الكود');
    } catch {
      toast('النسخ مش متاح — اكتبه يدوي');
    }
  });
}
