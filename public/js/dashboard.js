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
