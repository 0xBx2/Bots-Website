'use strict';

/**
 * هوية الجهاز اللي الجلسة بتقدّمها لواتساب.
 *
 * واتساب بيربط الجهاز بالهوية اللي قدّمها وقت الاقتران. لو نفس الجلسة قدّمت
 * جهاز مختلف بعد كده، واتساب بيعتبرها جهاز تاني. عشان كده الهوية بتتحفظ في
 * ملف جوه مجلد الجلسة (browser.json) أول مرة، وبتتقرا في كل اتصال — من الموقع
 * ومن البوت — فالجلسة بتقدّم نفس الجهاز على طول.
 *
 * - جلسة جديدة (لسه مش مربوطة): افتراضي المكتبة نفسه، Android.
 * - جلسة كانت مربوطة قبل الملف ده: Ubuntu زي ما كانت بالحرف، من غير أي تدخل.
 */

const fs = require('fs');
const path = require('path');

const IDENTITY_FILE = 'browser.json';

// احتياطي لو الإصدار المسطّب أقدم من غير Browsers — نفس قيم المكتبة.
const FALLBACK_UBUNTU = ['Ubuntu', 'Chrome', '22.04.4'];
const FALLBACK_ANDROID = ['Chrome', 'Android', '15'];

function validTuple(tuple) {
  return Array.isArray(tuple) && tuple.length === 3 && tuple.every((p) => typeof p === 'string' && p.length > 0);
}

/** القيمة من المكتبة، ولو مش موجودة أو رمت خطأ بنرجع الاحتياطي. */
function fromLibrary(Browsers, kind) {
  const fallback = kind === 'androidPhone' ? FALLBACK_ANDROID : FALLBACK_UBUNTU;
  try {
    if (Browsers && typeof Browsers[kind] === 'function') {
      const tuple = Browsers[kind]('Chrome');
      if (validTuple(tuple)) return tuple.slice();
    }
  } catch {
    /* بنكمل بالاحتياطي */
  }
  return fallback.slice();
}

/** الهوية المحفوظة للجلسة، أو null لو مفيش ملف سليم. */
function readIdentity(dir) {
  try {
    const raw = fs.readFileSync(path.join(dir, IDENTITY_FILE), 'utf8');
    const parsed = JSON.parse(raw);
    const tuple = parsed && parsed.browser;
    if (validTuple(tuple)) return tuple.slice();
  } catch {
    /* مفيش ملف أو تالف — بنحسبها من الأول */
  }
  return null;
}

function writeIdentity(dir, tuple, onWarn) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, IDENTITY_FILE);
    const tmp = `${target}.${process.pid}.tmp`;
    // كتابة على ملف مؤقت وبعدها rename: القارئ (الموقع أو البوت) بيشوف نسخة
    // كاملة، عمره ما يقرا ملف نصه مكتوب.
    fs.writeFileSync(tmp, JSON.stringify({ browser: tuple, saved_at: new Date().toISOString() }, null, 2) + '\n');
    fs.renameSync(tmp, target);
  } catch (err) {
    if (onWarn) onWarn(`مش قادر أحفظ هوية الجهاز في ${dir}: ${err.message}`);
  }
}

/** الجلسة اتـربطت قبل كده؟ بنقرا creds.json من غير ما نحمّل الاعتماد كله. */
function credsRegistered(dir) {
  try {
    const creds = JSON.parse(fs.readFileSync(path.join(dir, 'creds.json'), 'utf8'));
    if (!creds || typeof creds !== 'object') return false;
    return creds.registered === true || !!(creds.me && creds.me.id);
  } catch {
    return false;
  }
}

/**
 * هوية الجهاز لجلسة معيّنة.
 * @param {{dir: string, Browsers?: object, onWarn?: (msg: string) => void}} opts
 * @returns {string[]} مصفوفة [نظام، متصفح، إصدار]
 */
function resolveBrowser({ dir, Browsers, onWarn } = {}) {
  if (!dir) return fromLibrary(Browsers, 'androidPhone');

  const stored = readIdentity(dir);
  if (stored) return stored;

  // جلسة مربوطة قبل ما الملف ده يتحفظ: كانت بتقدّم Ubuntu، وبتفضل عليه.
  const legacy = credsRegistered(dir);
  const tuple = legacy ? fromLibrary(Browsers, 'ubuntu') : fromLibrary(Browsers, 'androidPhone');
  writeIdentity(dir, tuple, onWarn);
  return tuple;
}

module.exports = { resolveBrowser, readIdentity, IDENTITY_FILE };
