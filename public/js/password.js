import { api } from './api.js';

// صفحتين بيستخدموا السكريبت ده: /forgot (تطلب رابط) و /reset (تحط كلمة سر جديدة)
const form = document.getElementById('auth-form');
const errorEl = document.getElementById('auth-error');
const okEl = document.getElementById('auth-ok');

function show(el, message) {
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
}

function hide(...els) {
  els.forEach((el) => {
    if (el) el.hidden = true;
  });
}

if (form) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    hide(errorEl, okEl);

    const mode = form.dataset.mode;
    const button = form.querySelector('button[type="submit"]');
    const data = Object.fromEntries(new FormData(form).entries());

    // تأكيد كلمة السر بيتقارن هنا في المتصفح بس، السيرفر بياخد كلمة واحدة
    if (mode === 'reset' && data.password !== data.password2) {
      show(errorEl, 'كلمتين السر مش زي بعض.');
      return;
    }

    button.disabled = true;
    const label = button.textContent;
    button.textContent = 'لحظة…';

    try {
      if (mode === 'forgot') {
        const res = await api('/api/auth/forgot', { method: 'POST', body: { email: data.email } });
        show(okEl, res.message || 'لو البريد ده مسجل عندنا، هيوصلك رابط على بريدك.');
        if (res.devLink) {
          const link = document.createElement('a');
          link.href = res.devLink;
          link.textContent = 'رابط الاستعادة (وضع تطوير)';
          link.style.display = 'block';
          link.style.marginTop = '8px';
          okEl.appendChild(link);
        }
        form.reset();
      } else {
        const res = await api('/api/auth/reset', {
          method: 'POST',
          body: { token: data.token, password: data.password },
        });
        show(okEl, res.message || 'كلمة السر اتغيرت. سجّل دخول بكلمة السر الجديدة.');
        form.reset();
        setTimeout(() => {
          window.location.href = '/login';
        }, 1800);
      }
    } catch (err) {
      show(errorEl, err.message);
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}
