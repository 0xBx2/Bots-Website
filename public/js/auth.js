import { api } from './api.js';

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

    const button = form.querySelector('button[type="submit"]');
    const data = Object.fromEntries(new FormData(form).entries());
    button.disabled = true;
    button.dataset.label = button.textContent;
    button.textContent = 'لحظة…';

    try {
      if (form.dataset.mode === 'signup') {
        const res = await api('/api/auth/signup', { method: 'POST', body: data });
        show(okEl, res.message || ' حسابك اتعمل بنجاح ، روح علي البريد لو ملقيتش لينك التفعيل اتأكد من ال Spam ، ولو واجهتك اي مشكله كلم دعم الموقع .');
        if (res.devLink) {
          const link = document.createElement('a');
          link.href = res.devLink;
          link.textContent = 'رابط التفعيل (وضع تطوير)';
          link.style.display = 'block';
          link.style.marginTop = '8px';
          okEl.appendChild(link);
        }
        form.reset();
      } else {
        const res = await api('/api/auth/login', { method: 'POST', body: data });
        window.location.href = res.redirect || data.next || '/dashboard';
      }
    } catch (err) {
      show(errorEl, err.message);
    } finally {
      button.disabled = false;
      button.textContent = button.dataset.label || button.textContent;
    }
  });
}
