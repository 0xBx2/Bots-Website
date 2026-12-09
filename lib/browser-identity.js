'use strict';

/**
 * هوية الجهاز اللي الجلسة بتقدّمها لواتساب.
 *
 * واتساب بيربط الجهاز بالهوية اللي قدّمها وقت الاقتران. لو نفس الجلسة قدّمت
 * جهاز مختلف بعد كده، واتساب بيعتبرها جهاز تاني. عشان كده الهوية بتتحفظ في
 * ملف جوه مجلد الجلسة (browser.json) أول مرة، وبتتقرا في كل اتصال — من الموقع
 * ومن البوت — فالجلسة بتقدّم نفس الجهاز على طول.
 *
 * فيه هويتين لكل جلسة:
 * - pair: اللي بنسجّل بيها (الاقتران). دي اللي بتتبعت مرة واحدة في الـ hello
 *   وبيانات التسجيل، وبتفضل هي نفسها حتى في إعادة الاتصال بعد 515.
 *   للجلسات الجديدة: Ubuntu/Chrome — هي اللي اتجربت واشتغلت على السيرفر.
 *   (الأندرويد بيرفضه واتساب وقت الاقتران.)
 * - connect: اللي بنقدّمها بعد ما الجلسة تتربط. للجلسات الجديدة: Android،
 *   لأن السيرفر بيسلّم رسايل «مشاهدة مرة واحدة» للجهاز اللي بيتعرف عليه
 *   كموبايل. بعد التسجيل الاتصال بيبعت login مش registration، فالتبديل هنا
 *   ما بيعيدش الاقتران.
 *
 * الجلسات اللي كانت مربوطة قبل الملف ده بتفضل Ubuntu في الاتنين زي ما كانت.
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

/** الهويات المحفوظة للجلسة، أو null لو مفيش ملف سليم. */
function readIdentity(dir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(dir, IDENTITY_FILE), 'utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    // browser = الشكل القديم (هوية واحدة)
    const pair = validTuple(parsed.pair) ? parsed.pair.slice() : validTuple(parsed.browser) ? parsed.browser.slice() : null;
    if (!pair) return null;
    const connect = validTuple(parsed.connect) ? parsed.connect.slice() : pair.slice();
    return { pair, connect };
  } catch {
    /* مفيش ملف أو تالف — بنحسبها من الأول */
  }
  return null;
}

function writeIdentity(dir, identities, onWarn) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, IDENTITY_FILE);
    const tmp = `${target}.${process.pid}.tmp`;
    // كتابة على ملف مؤقت وبعدها rename: القارئ (الموقع أو البوت) بيشوف نسخة
    // كاملة، عمره ما يقرا ملف نصه مكتوب.
    const body = {
      pair: identities.pair,
      connect: identities.connect,
      browser: identities.pair, // للتوافق مع أي قارئ قديم
      saved_at: new Date().toISOString(),
    };
    fs.writeFileSync(tmp, JSON.stringify(body, null, 2) + '\n');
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
 * @param {{dir: string, Browsers?: object, onWarn?: (msg: string) => void, phase?: 'pair'|'connect'}} opts
 * @returns {string[]} مصفوفة [نظام، متصفح، إصدار]
 */
function resolveBrowser({ dir, Browsers, onWarn, phase = 'pair' } = {}) {
  const wantConnect = phase === 'connect';
  if (!dir) return fromLibrary(Browsers, wantConnect ? 'androidPhone' : 'ubuntu');

  let identities = readIdentity(dir);
  if (!identities) {
    // جلسة مربوطة قبل ما الملف ده يتحفظ: كانت بتقدّم Ubuntu، وبتفضل عليه في
    // الاتنين — مفيش أي تغيير عليها.
    const legacy = credsRegistered(dir);
    identities = {
      pair: fromLibrary(Browsers, 'ubuntu'),
      connect: legacy ? fromLibrary(Browsers, 'ubuntu') : fromLibrary(Browsers, 'androidPhone'),
    };
    writeIdentity(dir, identities, onWarn);
  }
  return (wantConnect ? identities.connect : identities.pair).slice();
}

module.exports = { resolveBrowser, readIdentity, IDENTITY_FILE };
