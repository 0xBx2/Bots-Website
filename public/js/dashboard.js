import { api, toast } from './api.js';

document.querySelectorAll('[data-remove]').forEach((button) => {
  button.addEventListener('click', async () => {
    const id = button.dataset.remove;
    if (!window.confirm('متأكد إنك عايز تفصل الرقم ده؟')) return;
    button.disabled = true;
    try {
      await api(`/api/sessions/${id}`, { method: 'DELETE' });
      toast('تم فصل الرقم');
      setTimeout(() => window.location.reload(), 600);
    } catch (err) {
      button.disabled = false;
      toast(err.message);
    }
  });
});

document.querySelectorAll('[data-limit]').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    toast('وصلت لحد الخطة المجانية — رقّم واحد. شوف الخطط للترقية.');
  });
});

// حالة كل رقم بتتحدث من السيرفر كل ١٥ ثانية (متصل / مش متصل)
async function refreshStatus() {
  let data;
  try {
    data = await api('/api/sessions/status');
  } catch {
    return;
  }
  const map = new Map((data.sessions || []).map((row) => [row.id, row]));
  let connected = 0;

  document.querySelectorAll('[data-live-id]').forEach((badge) => {
    const row = map.get(badge.dataset.liveId);
    if (!row || row.status === 'removed' || row.status === 'pending') return;
    const on = !!row.connected;
    if (on) connected += 1;
    badge.classList.toggle('status--live', on);
    badge.classList.toggle('status--off', !on);
    badge.innerHTML = '<i></i>' + (on ? 'متصل الآن' : 'غير متصل');
    badge.title = row.reason || (on ? 'نبضة حديثة من البوت' : 'مفيش نبضة حديثة');
  });

  const counter = document.getElementById('live-count');
  if (counter) counter.textContent = String(connected);
}

if (document.querySelector('[data-live-id]')) {
  setInterval(refreshStatus, 15000);
  refreshStatus();
}

// إعادة إرسال رابط التفعيل (لما البريد لسه ما اتفعّلش)
const resendButton = document.querySelector('[data-resend]');
if (resendButton) {
  resendButton.addEventListener('click', async () => {
    resendButton.disabled = true;
    try {
      const res = await api('/api/auth/resend', { method: 'POST' });
      toast(res.message || 'بعتنا رابط تفعيل جديد');
    } catch (err) {
      toast(err.message);
    } finally {
      setTimeout(() => {
        resendButton.disabled = false;
      }, 3000);
    }
  });
}

// خروج من كل الأجهزة: بيبطل كل التوكنات اللي اتعملت قبل كده
const logoutAllButton = document.querySelector('[data-logout-all]');
if (logoutAllButton) {
  logoutAllButton.addEventListener('click', async () => {
    if (!window.confirm('هتخرج من كل الأجهزة، وكل الجلسات المفتوحة هتتقفل. متأكد؟')) return;
    logoutAllButton.disabled = true;
    try {
      await api('/api/auth/logout-all', { method: 'POST', body: {} });
    } catch (err) {
      toast(err.message);
      logoutAllButton.disabled = false;
      return;
    }
    window.location.href = '/';
  });
}

// خروج من الحساب
const logoutButton = document.querySelector('[data-logout]');
if (logoutButton) {
  logoutButton.addEventListener('click', async () => {
    logoutButton.disabled = true;
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      /* الكوكي بيتمسح من السيرفر؛ بنكمل للرئيسية */
    }
    window.location.href = '/';
  });
}
