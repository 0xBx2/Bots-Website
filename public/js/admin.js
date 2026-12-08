import { api, toast } from './api.js';

document.querySelectorAll('[data-plan-user]').forEach((button) => {
  button.addEventListener('click', async () => {
    const id = button.dataset.planUser;
    const plan = button.dataset.plan;
    const label = button.dataset.planLabel || plan;
    button.disabled = true;
    try {
      await api(`/api/admin/users/${id}/plan`, { method: 'POST', body: { plan } });
      toast(`تم التحويل للخطة ${label}`);
      setTimeout(() => window.location.reload(), 550);
    } catch (err) {
      button.disabled = false;
      toast(err.message);
    }
  });
});
