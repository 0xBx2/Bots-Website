'use strict';

/**
 * بوابة الأوامر التقيلة — تهدئة لكل مرسل + سقف للتشغيل المتوازي.
 *
 * الأوامر اللي بتشغّل ffmpeg أو sharp أو تنزيل من النت (.soundsticker، .attp،
 * .q، .voicechanger، .play، .video…) كانت بتشتغل من غير أي حد: عشرين رسالة
 * ورا بعض = عشرين عملية تقيلة في نفس اللحظة، والسيرفر كله بيقف.
 *
 * دلوقتي: نفس المرسل يستنى شوية بين الأمر والتاني (افتراضي ٥ ثواني)،
 * ومفيش أكتر من ٤ أوامر تقيلة شغالة في نفس الوقت في البوت كله.
 * أي حد يعدّي الحد بياخد رد قصير، ومفيش أي أمر بيتغيّر شغله.
 */

// أسماء الأوامر اللي بتستهلك معالج أو نت
const HEAVY = new Set([
  'play',
  'video',
  'mp4',
  'soundtik',
  'mediafire',
  'sticker',
  'take',
  'text',
  'attp',
  'q',
  'blur',
  'crop',
  'wasted',
  'simp',
  'stupid',
  'toimg',
  'tovn',
  'voicechanger',
  'soundsticker',
  'videosticker',
  'groupstatus',
]);

/** رقم من متغير بيئة — القيمة الغلط بترجع للافتراضي */
function numEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

const COOLDOWN_MS = numEnv('HEAVY_COOLDOWN_MS', 5000);
const MAX_CONCURRENT = Math.max(1, numEnv('HEAVY_CONCURRENCY', 4));
// أقصى عدد مرسلين بنفتكر وقتهم — عشان الماب ما تكبرش لوحدها
const MAX_TRACKED = 1000;

const lastAt = new Map(); // "session|sender" → وقت آخر أمر تقيل
let running = 0;

/** الأمر ده تقيل؟ */
function isHeavy(name) {
  return HEAVY.has(String(name || '').toLowerCase());
}

/** بنشيل اللي وقته خلص، وبعدها الأقدم لو لسه كتير */
function trim(now) {
  if (lastAt.size <= MAX_TRACKED) return;
  for (const [key, at] of lastAt) {
    if (now - at >= COOLDOWN_MS) lastAt.delete(key);
  }
  while (lastAt.size > MAX_TRACKED) lastAt.delete(lastAt.keys().next().value);
}

/**
 * بيحجز مكان للأمر.
 * بيرجع { ok: true, release } أو { ok: false, reason: 'cooldown'|'busy', wait }.
 * لازم release يتنادى في finally مهما حصل.
 */
function acquire(name, senderKey) {
  const key = String(senderKey || '');
  const now = Date.now();
  trim(now);

  if (key) {
    const last = lastAt.get(key) || 0;
    if (COOLDOWN_MS > 0 && last && now - last < COOLDOWN_MS) {
      return { ok: false, reason: 'cooldown', wait: Math.max(1, Math.ceil((COOLDOWN_MS - (now - last)) / 1000)) };
    }
  }
  if (running >= MAX_CONCURRENT) return { ok: false, reason: 'busy', wait: 0 };

  if (key) lastAt.set(key, now);
  running += 1;
  let released = false;
  return {
    ok: true,
    release() {
      if (released) return;
      released = true;
      running = Math.max(0, running - 1);
    },
  };
}

/** الرد اللي بيتبعت للي عدّى الحد */
function refusal(result) {
  if (!result || result.ok) return '';
  return result.reason === 'busy'
    ? 'البوت مشغول دلوقتي — جرّب تاني بعد ثانيتين.'
    : `استنى ${result.wait} ثانية بين أمر وأمر.`;
}

/** للاختبارات */
function stats() {
  return { running, cooldownMs: COOLDOWN_MS, maxConcurrent: MAX_CONCURRENT, tracked: lastAt.size };
}

function reset() {
  lastAt.clear();
  running = 0;
}

module.exports = { HEAVY, COOLDOWN_MS, MAX_CONCURRENT, isHeavy, acquire, refusal, stats, reset };
