import { api, renderCode, formatTime, toast } from './api.js';

// اسم الجلسة جاي من المستخدم — بنهرّبه قبل أي innerHTML
const esc = (value) =>
  String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));

const form = document.getElementById('pair-form');

if (form) {
  const errorEl = document.getElementById('pair-error');
  const submit = document.getElementById('pair-submit');
  const codeStep = document.getElementById('code-step');
  const doneStep = document.getElementById('done-step');
  const cells = document.getElementById('code-cells');
  const summary = document.getElementById('code-summary');
  const statusEl = document.getElementById('code-status');
  const waitEl = document.getElementById('pair-wait');
  const ringValue = document.getElementById('ring-value');
  const ringTime = document.getElementById('ring-time');
  const stepper = document.getElementById('stepper');
  const dial = document.getElementById('dial');
  const phoneInput = document.getElementById('phone');
  const labelInput = document.getElementById('label');

  const RING = 2 * Math.PI * 26;
  if (ringValue) {
    ringValue.style.strokeDasharray = String(RING);
    ringValue.style.strokeDashoffset = '0';
  }

  let current = null;
  let tick = null;
  let poll = null;
  let busy = false;

  function setStep(n) {
    if (!stepper) return;
    [...stepper.children].forEach((li) => {
      const step = Number(li.dataset.step);
      li.classList.toggle('is-active', step === n);
      li.classList.toggle('is-done', step < n);
    });
  }

  function stopTimers() {
    if (tick) clearInterval(tick);
    if (poll) clearInterval(poll);
    tick = null;
    poll = null;
  }

  function startCountdown(expiresAt, totalMs) {
    if (tick) clearInterval(tick);
    const update = () => {
      const left = expiresAt - Date.now();
      const ratio = Math.max(0, Math.min(1, left / totalMs));
      if (ringValue) ringValue.style.strokeDashoffset = String(RING * (1 - ratio));
      if (ringTime) ringTime.textContent = formatTime(left);
      if (left <= 0) {
        clearInterval(tick);
        tick = null;
        if (waitEl) waitEl.hidden = true;
        statusEl.textContent = 'انتهت صلاحية الكود — اطلب كود جديد.';
        statusEl.classList.add('is-expired');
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
          showDone(res);
        } else if (res.code && current && res.code !== current.code) {
          // واتساب رفض الكود الثابت والسيرفر جاب كود جديد: نعرضه فورًا
          current = { ...current, code: res.code, expiresAt: res.expiresAt };
          renderCode(cells, res.code);
          [...cells.children].forEach((cell, i) => {
            cell.style.animationDelay = `${i * 45}ms`;
            cell.classList.add('is-typed');
          });
          statusEl.classList.remove('is-expired');
          statusEl.textContent = 'الكود اتغيّر — اكتب الكود الجديد اللي فوق.';
          startCountdown(res.expiresAt, current.ttlMs || 150000);
          toast('كود جديد من واتساب');
        } else if (res.status === 'removed' || res.status === 'disconnected') {
          stopTimers();
          if (waitEl) waitEl.hidden = true;
          // السبب اللي السيرفر سجّله (زي رفض واتساب للكود) أهم من رسالة عامة
          statusEl.textContent = res.error
            ? `الجلسة اتقفلت: ${res.error} — اطلب كود جديد.`
            : 'الجلسة اتقفلت — اطلب كود جديد.';
        }
      } catch {
        /* أخطاء الشبكة المؤقتة مش بتوقف المحاولة */
      }
    }, 3500);
  }

  function showDone(session) {
    setStep(3);
    codeStep.hidden = true;
    doneStep.hidden = false;
    const text = document.getElementById('done-text');
    if (text) {
      text.innerHTML = `الجلسة <b>${esc(session.label)}</b> على الرقم <span dir="ltr" class="mono">+${esc(session.phone)}</span> متصلة دلوقتي.`;
    }
  }

  function resetToForm() {
    stopTimers();
    codeStep.hidden = true;
    doneStep.hidden = true;
    form.hidden = false;
    setStep(1);
    errorEl.hidden = true;
    statusEl.classList.remove('is-expired');
  }

  async function requestCode() {
    if (busy) return;
    let digits = String(phoneInput.value || '').replace(/\D/g, '').replace(/^0+/, '');
    // لو لصق الرقم بكود الدولة كامل والمفتاح كمان مختار، منكررش الكود
    const dialCode = String(dial.value || '');
    if (dialCode && digits.startsWith(dialCode) && digits.length - dialCode.length >= 8) {
      digits = digits.slice(dialCode.length);
    }
    errorEl.hidden = true;

    if (digits.length < 7 || digits.length > 12) {
      errorEl.textContent = 'اكتب رقم صحيح من غير 0 في الأول.';
      errorEl.hidden = false;
      phoneInput.focus();
      return;
    }

    busy = true;
    submit.disabled = true;
    submit.textContent = 'جاري الطلب…';
    const againBtn = document.getElementById('pair-again');
    if (againBtn) againBtn.disabled = true;
    const inCodeStep = codeStep && !codeStep.hidden;
    if (inCodeStep) {
      statusEl.classList.remove('is-expired');
      statusEl.textContent = 'بنعمل كود جديد…';
    }

    try {
      const res = await api('/api/sessions/pair', {
        method: 'POST',
        body: { phone: dial.value + digits, label: labelInput.value || 'رقم واتساب' },
      });

      current = res;
      renderCode(cells, res.code);
      [...cells.children].forEach((cell, i) => {
        cell.style.animationDelay = `${i * 45}ms`;
        cell.classList.add('is-typed');
      });

      form.hidden = true;
      doneStep.hidden = true;
      codeStep.hidden = false;
      setStep(2);
      if (waitEl) waitEl.hidden = false;
      summary.innerHTML = `الجلسة: ${esc(res.label)} — <span dir="ltr" class="mono">+${esc(res.phone)}</span>`;
      statusEl.classList.remove('is-expired');
      statusEl.textContent = 'افتح واتساب: الإعدادات ← الأجهزة المرتبطة ← ربط برقم الهاتف.';
      startCountdown(res.expiresAt, res.ttlMs || 2 * 60 * 1000);
      startPolling(res.id);
      toast(res.mock ? 'كود تجريبي — المكتبة غير متصلة' : 'تم إنشاء كود الاقتران');
    } catch (err) {
      // لو إحنا في خطوة الكود، رسالة الخطأ لازم تظهر هنا: #pair-error جوه
      // الفورم المخفي، فكان الفشل بيبان كأن الزرار مش شغال.
      if (codeStep && !codeStep.hidden) {
        statusEl.textContent = err.message;
        statusEl.classList.add('is-expired');
        if (waitEl) waitEl.hidden = true;
        toast(err.message);
      } else {
        errorEl.textContent = err.message;
        errorEl.hidden = false;
      }
    } finally {
      busy = false;
      submit.disabled = false;
      submit.textContent = 'اطلب الكود';
      if (againBtn) againBtn.disabled = false;
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    requestCode();
  });

  document.getElementById('pair-again')?.addEventListener('click', () => {
    // مش بنوقف المؤقتات هنا: لو الطلب فشل، الكود القديم ممكن يكون لسه شغال
    // ولسه عايزين نعرف لو الربط حصل. requestCode بيعيد تشغيل الاتنين لو نجح.
    requestCode();
  });

  document.getElementById('change-number')?.addEventListener('click', resetToForm);
  document.getElementById('pair-another')?.addEventListener('click', resetToForm);

  document.getElementById('copy-code')?.addEventListener('click', async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.code);
      toast('اتنسخ الكود');
    } catch {
      toast('النسخ مش متاح — اكتبه يدوي');
    }
  });
}
