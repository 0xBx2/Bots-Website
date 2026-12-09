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
    limits: { downloads: 10 },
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
    limits: { downloads: 50 },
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
    limits: { downloads: Infinity },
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

// ترتيب الخطط من الأقل للأعلى — بوابة أوامر البوت بتقارن بيه
const LEVELS = { free: 0, paid: 1, unlimited: 2 };

/**
 * هل خطة الحساب بتسمح بمتطلب الأمر؟
 * أي متطلب مش معروف = مرفوض، وأي خطة مش معروفة بتتحسب مجانية — البوابة بتقفل مش بتفتح.
 */
function meetsPlan(planId, required) {
  if (!Object.prototype.hasOwnProperty.call(LEVELS, required)) return false;
  const have = Object.prototype.hasOwnProperty.call(LEVELS, planId) ? LEVELS[planId] : LEVELS.free;
  return have >= LEVELS[required];
}

function planFor(user) {
  return PLANS[user && user.plan] || PLANS.free;
}

/** حد الاستخدام اليومي لحاجة معيّنة حسب الخطة (downloads مثلًا) */
function limitForName(planId, name) {
  const plan = PLANS[planId] || PLANS.free;
  const limits = plan.limits || PLANS.free.limits || {};
  return limits[name];
}

function limitFor(user) {
  const plan = planFor(user);
  return plan.maxNumbers;
}

module.exports = { PLANS, LEVELS, meetsPlan, planFor, limitFor, limitForName };
