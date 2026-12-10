import { api, toast } from './api.js';

// تغيير الخطة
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

// تفعيل أو شيل الأدمن
document.querySelectorAll('[data-admin-user]').forEach((button) => {
  button.addEventListener('click', async () => {
    const id = button.dataset.adminUser;
    const want = button.dataset.admin === '1';
    if (!want && !window.confirm('متأكد إنك عايز تشيل صفة الأدمن من الحساب ده؟')) return;
    button.disabled = true;
    try {
      await api(`/api/admin/users/${id}/admin`, { method: 'POST', body: { isAdmin: want } });
      toast(want ? 'الحساب بقى أدمن' : 'اتشالت صفة الأدمن');
      setTimeout(() => window.location.reload(), 550);
    } catch (err) {
      button.disabled = false;
      toast(err.message);
    }
  });
});

// حذف حساب: تأكيد مرتين (تحذير + كتابة البريد) والسيرفر بيتحقق من البريد كمان
document.querySelectorAll('[data-user-delete]').forEach((button) => {
  button.addEventListener('click', async () => {
    const id = button.dataset.userDelete;
    const email = button.dataset.userEmail || '';
    const count = button.dataset.userSessions || '0';
    if (!window.confirm(`حذف الحساب ${email} نهائيًا؟ هتتمسح أرقامه (${count}) وملفات جلساتها وبياناته، ومفيش رجوع.`)) return;
    const typed = window.prompt('للتأكيد اكتب بريد الحساب بالظبط:');
    if (typed === null) return;
    button.disabled = true;
    try {
      await api(`/api/admin/users/${id}/delete`, { method: 'POST', body: { confirmEmail: typed } });
      toast('الحساب اتحذف');
      setTimeout(() => window.location.reload(), 550);
    } catch (err) {
      button.disabled = false;
      toast(err.message);
    }
  });
});

// فصل رقم
document.querySelectorAll('[data-session-disconnect]').forEach((button) => {
  button.addEventListener('click', async () => {
    const id = button.dataset.sessionDisconnect;
    if (!window.confirm('فصل الرقم ده؟ الاتصال هيقف لحد ما صاحبه يطلبه تاني.')) return;
    button.disabled = true;
    try {
      await api(`/api/admin/sessions/${id}/disconnect`, { method: 'POST' });
      toast('الرقم اتفصل');
      setTimeout(() => window.location.reload(), 550);
    } catch (err) {
      button.disabled = false;
      toast(err.message);
    }
  });
});

// حذف رقم
document.querySelectorAll('[data-session-delete]').forEach((button) => {
  button.addEventListener('click', async () => {
    const id = button.dataset.sessionDelete;
    if (!window.confirm('حذف الرقم نهائيًا؟ ملفات الجلسة هتتمسح والرقم هيحتاج اقتران جديد من الأول.')) return;
    button.disabled = true;
    try {
      await api(`/api/admin/sessions/${id}/delete`, { method: 'POST' });
      toast('الرقم اتحذف');
      setTimeout(() => window.location.reload(), 550);
    } catch (err) {
      button.disabled = false;
      toast(err.message);
    }
  });
});
