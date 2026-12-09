'use strict';

/**
 * تعريف الخطط في مكان واحد: الحدود بتتقرأ من هنا في الويب وفي الـ API.
 * الخطة المدفوعة لسه من غير بوابة دفع — التفعيل يدوي من قاعدة البيانات (شوف README).
 */
const PLANS = {
  free: {
    id: 'free',
    name: 'المجانية',
    tagline: 'ابدأ برقم واحد',
    maxNumbers: 1,
    price: '0',
    currency: 'ج.م',
    available: true,
    features: [
      'رقم واتساب واحد',
      'كود اقتران من المتصفح',
      'لوحة تحكم للجلسة',
      'الأوامر الأساسية في البوت',
    ],
  },
  paid: {
    id: 'paid',
    name: 'المدفوعة',
    tagline: 'لأكتر من رقم',
    maxNumbers: 3,
    price: null,
    currency: 'ج.م',
    // مش معروضة للشراء: بتتفعّل من لوحة الإدارة زي غير المحدودة
    available: false,
    features: ['٣ أرقام واتساب', 'كود اقتران من المتصفح', 'لوحة تحكم للجلسة', 'أوامر البوت الأساسية'],
  },
  unlimited: {
    id: 'unlimited',
    name: 'غير المحدودة',
    tagline: 'أرقام بلا حدود',
    maxNumbers: Infinity,
    price: null,
    currency: 'ج.م',
    available: false,
    features: [
      'أرقام واتساب غير محدودة',
      'كل أوامر البوت',
      'إدارة جلسات متعددة في نفس الوقت',
      'أولوية في الدعم والتحديثات',
    ],
  },
};

function planFor(user) {
  return PLANS[user && user.plan] || PLANS.free;
}

function limitFor(user) {
  const plan = planFor(user);
  return plan.maxNumbers;
}

module.exports = { PLANS, planFor, limitFor };
