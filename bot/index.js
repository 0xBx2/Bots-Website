'use strict';

/**
 * بوت حَيدرة — العملية اللي بتشغّل الأوامر على الأرقام المربوطة.
 * بيقرأ الجلسات من نفس قاعدة بيانات الموقع (data/haydra.db) وملفات الاعتماد من sessions/،
 * وبيتابع الجديد كل 20 ثانية عشان أي رقم تربطه من الموقع يشتغل من غير restart.
 *
 * التشغيل: npm run bot
 */

require('dotenv').config();

// البيانات اللي البوت بيكتبها خاصة: إعدادات الأرقام، ميديا «مشاهدة مرة واحدة»،
// ملفات الجلسات (مفاتيح الاعتماد). الافتراضي على السيرفر 0644/0755 — أي يوزر
// تاني على الجهاز يقدر يقراها. الـ umask ده بيخلي كل ملف جديد 0600 وكل مجلد 0700.
process.umask(0o077);

const fs = require('fs');
const path = require('path');
const { initDb, getDb } = require('../lib/db');
const { listLinked, sessionDir, sessionsDir, purgeSessionData, markDisconnected: markSessionDisconnected } = require('../lib/session-store');
const status = require('../lib/session-status');
const { resolveBrowser } = require('../lib/browser-identity');
const viewOnce = require('../lib/view-once');
const { PLANS, meetsPlan, limitForName } = require('../lib/plans');
const forward = require('./lib/forward');
const autoStatus = require('./lib/status');
const guards = require('./lib/guards');
const mediaCache = require('./lib/media-cache');
const usage = require('./lib/usage');
const prefs = require('./lib/prefs');
const topmembers = require('./lib/topmembers');
const soundSticker = require('./lib/soundsticker');
const heavy = require('./lib/heavy');
const mute = require('./lib/mute');
const { senderJids, userOf, accountJids } = require('./lib/group');
const { isDeveloperNumber } = require('./lib/owner-guard');

const PREFIX = process.env.BOT_PREFIX || '.';
// سقف زمني لأي انتظار شبكة في مسار الاتصال: انتظار مفتوح = جلسة (ومعاها sync) تقف للأبد
const VERSION_TIMEOUT_MS = 15 * 1000;
// ده سقف تجهيز الاتصال بس: من أول connect لحد ما السوكيت يتعمل والمستمعين يتسجلوا.
// connect() بترجع قبل ما واتساب يقول «مفتوح»، فالسقف ده مش سقف على الاتصال نفسه.
const CONNECT_TIMEOUT_MS = 90 * 1000;

/** بيرفض بعد ms لو الـpromise ما خلصش — من غير ما نلمس المكتبة */
function withTimeout(promise, ms, message) {
  let timer = null;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
    timer.unref?.();
  });
  return Promise.race([promise, limit]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
const startedAt = Date.now();
// إشعارات مؤقتة (منع الخاص والغياب) عشان ما نزعجش نفس الشخص كل رسالة
const pmNotified = new Map();
const afkNotified = new Map();

// مكتبة تنزيل الميديا بتنده ctx.logger.info في مسار إعادة الطلب — بنسكّته
// بدل ما نطبع أي حاجة مش مفيدة
const quietLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  trace: () => {},
  child: () => quietLogger,
};

/**
 * بصمة الكود اللي شغال دلوقتي: نسخة كود استيكر الصوت وحجم الملف وتاريخ آخر تعديل.
 * عشان أي حد يشوف اللوج يعرف على طول إذا الرفع وصل ولا السيرفر لسه على كود قديم.
 */
function buildStamp() {
  const parts = [];
  if (process.env.BUILD_HASH) parts.push(process.env.BUILD_HASH);
  try {
    const file = require.resolve('./lib/soundsticker');
    const stat = fs.statSync(file);
    const when = new Date(stat.mtimeMs).toISOString().slice(0, 16).replace('T', ' ');
    parts.push(`soundsticker ${soundSticker.VERSION || '?'}`);
    parts.push(`${Math.round(stat.size / 1024)}KB`);
    parts.push(when);
  } catch {
    parts.push('soundsticker ?');
  }
  return parts.join(' · ');
}

function banner() {
  const name = ['HAY', 'DRA'].join('');
  console.log(`
  ╔════════════════════════════════════════════╗
     ${name}  ·  BOT RUNTIME  v1
     © 2026 ${name} — All rights reserved
     github.com/0xBx2
  ╚════════════════════════════════════════════╝
  الكود الشغال: ${buildStamp()}
`);
}

/**
 * أخطاء غير متزامنة: أي رفض Promise ما اتلقطش كان بيوقّع العملية كلها،
 * يعني كل الأرقام بتفصل مرة واحدة. دلوقتي بنسجّله ونكمّل — نفس اللي الموقع
 * بيعمله — ولو الأخطاء كترت أوي بنقفل عشان الپانل يعيد التشغيل بدل ما نفضل
 * في حالة غريبة.
 */
const crashTimes = [];
process.on('unhandledRejection', (err) => {
  console.error('[unhandledRejection]', err && err.stack ? err.stack : err);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err && err.stack ? err.stack : err);
  const now = Date.now();
  crashTimes.push(now);
  while (crashTimes.length && now - crashTimes[0] > 60000) crashTimes.shift();
  if (crashTimes.length >= 10) {
    console.error('[uncaughtException] 10 أخطاء في دقيقة — بقفل عشان يتعاد التشغيل');
    process.exit(1);
  }
});

/** الجلسة اتشالت من المنصة؟ (الصف بقى 'removed' أو اتمسح خالص) */
function sessionDeleted(id) {
  try {
    const row = getDb().prepare('SELECT status FROM wa_sessions WHERE id = ?').get(id);
    return !row || row.status === 'removed';
  } catch {
    return false;
  }
}

/**
 * سباق الموقع والبوت: الموقع بيمسح مجلد الجلسة على طول بعد ما يعلّمها 'removed'،
 * والبوت ممكن يكون لسه بيكتب فيه (creds/keys) فيرجّعه تاني. البوت بيقفل السوكيت
 * وبعدها بيمسح المجلد بنفسه — فآخر واحد بيقفل هو اللي بيسيب الديسك نضيف.
 * ميديا «مشاهدة مرة واحدة» (data/viewonce) مش بتتمسح مع الجلسة — بتفضل على الديسك.
 */
function cleanupDeletedSession(id) {
  if (!sessionDeleted(id)) return;
  try {
    const removed = purgeSessionData(id);
    // كاش البوت بيتفضّى كمان، وإلا أي كتابة بعد كده بترجّع بيانات الجلسة للملفات
    prefs.forget(id);
    usage.forget(id);
    mute.forget(id);
    soundSticker.forgetSession(id);
    console.log('  مسحنا ملفات جلسة اتشالت من المنصة:', id, removed.join(', '));
  } catch (err) {
    console.error('  مش قادر أمسح ملفات الجلسة', id, err && err.message ? err.message : err);
  }
}

/**
 * الجلسة اتشالت من المنصة؟ بننضّف مجلدها ونرجّع true عشان اللي بينده يوقف.
 * connect() بتناديها بعد كل await: الموقع بيمسح المجلد في أي لحظة، وأي كتابة
 * بعده (ملفات الاعتماد، هوية الجهاز) بترجّعه تاني من الصفر.
 */
function stopIfDeleted(id) {
  if (!sessionDeleted(id)) return false;
  cleanupDeletedSession(id);
  return true;
}

/**
 * الملفات اللي اتكتبت قبل الـ umask كانت 0644 — بنقفلها مرة واحدة عند التشغيل.
 * أي حاجة تفشل بتتخطى، ومفيش أي قراءة أو كتابة للمحتوى هنا.
 */
function tightenPermissions(dataDir) {
  const chmod = (file, mode) => {
    try {
      fs.chmodSync(file, mode);
    } catch {
      /* مش قادر أعدّلها: نكمل */
    }
  };
  const sweep = (dir) => {
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch {
      return;
    }
    chmod(dir, 0o700);
    for (const name of names) {
      const full = path.join(dir, name);
      let st;
      try {
        st = fs.statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) sweep(full);
      else chmod(full, 0o600);
    }
  };
  let entries = [];
  try {
    entries = fs.readdirSync(dataDir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (name.endsWith('.json') || name === 'cookies.txt') chmod(path.join(dataDir, name), 0o600);
  }
  sweep(path.join(dataDir, 'viewonce'));
  sweep(sessionsDir());
}

function loadCommands() {
  const dir = path.join(__dirname, 'commands');
  const map = new Map();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    let cmd;
    try {
      cmd = require(path.join(dir, file));
    } catch (err) {
      console.error(`  ⚠ أمر ${file} مش قادر يتحمّل، تخطيناه:`, err.message);
      continue;
    }
    if (!cmd || !cmd.name || typeof cmd.run !== 'function') continue;
    // أمر بيعلن خطة مش موجودة: بيتحمّل عادي بس البوابة هتقفله وقت التنفيذ
    if (cmd.plan && !PLANS[cmd.plan]) {
      console.warn(`  ⚠ أمر ${cmd.name} بيطلب خطة مش معروفة (${cmd.plan}) — هيتقفل وقت التنفيذ`);
    }
    map.set(cmd.name, cmd);
    // الأسماء البديلة لازم تكون مصفوفة — قيمة غلط في ملف أمر متكسرش تحميل الباقي
    const aliases = Array.isArray(cmd.aliases) ? cmd.aliases : [];
    for (const alias of aliases) if (alias) map.set(String(alias), cmd);
  }
  return map;
}

function extractText(message) {
  return (
    message.conversation ||
    (message.extendedTextMessage && message.extendedTextMessage.text) ||
    (message.imageMessage && message.imageMessage.caption) ||
    (message.videoMessage && message.videoMessage.caption) ||
    // ردود الأزرار والقوائم بتوصل كنص في حقل مختلف
    (message.buttonsResponseMessage && message.buttonsResponseMessage.selectedButtonId) ||
    (message.templateButtonReplyMessage && message.templateButtonReplyMessage.selectedId) ||
    (message.listResponseMessage &&
      message.listResponseMessage.singleSelectReply &&
      message.listResponseMessage.singleSelectReply.selectedRowId) ||
    ''
  );
}

/** الـ jid من غير رقم الجهاز: 2010...:12@s.whatsapp.net → 2010...@s.whatsapp.net */
function bareJid(jid) {
  if (!jid) return '';
  const [user, server] = String(jid).split('@');
  return (String(user || '').split(':')[0] || '') + (server ? '@' + server : '');
}

/** جلسات «الرسائل لنفسي»: نفس حساب البوت (بالرقم أو بالـ LID) */
function selfJids(sock, creds) {
  const ids = new Set();
  // المكتبة مش بتحط user على السوكيت، فالمصدر الأساسي هو الاعتماد نفسه
  const me = (creds && creds.me) || (sock && sock.user) || {};
  if (me.id) ids.add(bareJid(me.id));
  if (me.lid) ids.add(bareJid(me.lid));
  return ids;
}

/**
 * كل رسالة اتعالجت بتتسجل هنا (ملف في data/ مش في الذاكرة)، فالرسالة الواحدة
 * تتنفذ مرة واحدة بالظبط — حتى لو نفس الرسالة وصلت مرتين أو البوت اتعاد تشغيله.
 * ده كمان اللي بيمنع ردود البوت نفسها من إنها تتحول لأوامر وتعمل سلسلة.
 */
function createSeenStore(file) {
  const MAX = 5000;
  const ids = new Set();
  let order = [];
  try {
    const raw = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    order = raw.slice(-MAX);
    for (const id of order) ids.add(id);
    if (raw.length > MAX * 2) fs.writeFileSync(file, order.join('\n') + '\n');
  } catch {
    // أول مرة: مفيش ملف
  }
  return {
    has(id) {
      return !!id && ids.has(String(id));
    },
    add(id) {
      const key = String(id || '');
      if (!key || ids.has(key)) return;
      ids.add(key);
      order.push(key);
      if (order.length > MAX) {
        const drop = order.splice(0, order.length - MAX);
        for (const old of drop) ids.delete(old);
        try {
          fs.writeFileSync(file, order.join('\n') + '\n');
        } catch {
          /* مش قادر أكتب — الذاكرة كفاية للجلسة دي */
        }
        return;
      }
      try {
        fs.appendFileSync(file, key + '\n');
      } catch {
        /* نفس الحكاية */
      }
    },
  };
}

/**
 * حد أمان للرسايل اللي بتيجي من نفس الحساب: لو الإرسال رجع من غير id
 * (أو حصل أي لف غريب) البوت ما يفضلش يرد على نفسه بلا نهاية.
 */
/**
 * ماب إشعارات مؤقتة بسقف: بنمسح اللي وقته خلص، ولو لسه كتير بنشيل الأقدم،
 * عشان الماب ما تفضلش تكبر مع كل رقم جديد يبعت.
 */
function rememberNotice(map, key, ttl, max = 2000) {
  const now = Date.now();
  map.set(key, now);
  if (map.size <= max) return;
  for (const [k, at] of map) if (now - at >= ttl) map.delete(k);
  while (map.size > max) map.delete(map.keys().next().value);
}

function makeSelfBudget(limit = 8, windowMs = 60 * 1000) {
  let hits = [];
  let warnedAt = 0;
  return {
    allow() {
      const now = Date.now();
      hits = hits.filter((t) => now - t < windowMs);
      if (hits.length >= limit) {
        if (now - warnedAt > windowMs) {
          warnedAt = now;
          console.warn(`  ⚠ أوامر كتير من نفس الحساب (${limit} في ${Math.round(windowMs / 1000)} ثانية) — مش هرد لحد ما تهدى`);
        }
        return false;
      }
      hits.push(now);
      return true;
    },
  };
}

async function start() {
  const dbFile = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'haydra.db');
  initDb(dbFile);
  tightenPermissions(path.dirname(path.resolve(dbFile)));
  // سجل الرسايل المتعالجة جنب قاعدة البيانات عشان يفضل بعد أي restart
  const seen = createSeenStore(path.join(path.dirname(path.resolve(dbFile)), 'bot-seen.log'));
  // مفتاح السجل: الجلسة + الشات + رقم الرسالة — فمفيش تصادم بين رقم ورقم،
  // ولا بين شات وشات، لو نفس المعرّف اتكرر في مكان تاني
  const seenKey = (sessionId, jid, id) => `${sessionId}|${jid || ''}|${id || ''}`;
  banner();

  const commands = loadCommands();
  console.log(`  الأوامر المحمّلة: ${[...new Set([...commands.values()].map((c) => c.name))].join(', ')}`);

  let baileys;
  try {
    baileys = await import('haydraxbaileys');
  } catch (err) {
    console.error('  haydraxbaileys غير متاحة — شغّل: npm install haydraxbaileys');
    console.error(' ', err.message);
    process.exit(1);
  }

  const makeWASocket = baileys.default || baileys.makeWASocket;
  const { useMultiFileAuthState, fetchLatestBaileysVersion, Browsers, downloadMediaMessage, getContentType } = baileys;

  if (typeof makeWASocket !== 'function' || typeof useMultiFileAuthState !== 'function') {
    console.error('  haydraxbaileys مش مصدّرة makeWASocket/useMultiFileAuthState — الإصدار غلط');
    process.exit(1);
  }

  // استيكرات الصوت: المكتبة بتشيل الحقل ١٣٤ وهو بيمر، فبنركّب hook في الذاكرة
  // مرة واحدة هنا عشان الرسايل الجاية بالصوت تتقرا صح (من غير أي تعديل في node_modules)
  try {
    soundSticker.installHooks(baileys.proto);
  } catch (err) {
    console.error('  ⚠ مش قادر أركّب قارئ استيكرات الصوت:', err.message);
  }

  // هوية الجهاز بقت لكل جلسة لوحدها ومحفوظة جوه مجلد الجلسة
  // (lib/browser-identity.js)، فالرقم المربوط بيفضل بيقدّم نفس الجهاز اللي
  // اتسجل بيه، والرقم الجديد بياخد افتراضي المكتبة.

  // إصدار واتساب ويب لازم يتجاب من واتساب: إصدار المكتبة الافتراضي قديم
  // وواتساب بيرفض الاتصال بيه. بنجيبه مرة وبنعيد الجلب كل 6 ساعات.
  const FALLBACK_VERSION = [2, 3000, 1058000251];
  let waVersion = null;
  let waVersionAt = 0;
  async function latestVersion() {
    if (waVersion && Date.now() - waVersionAt < 6 * 60 * 60 * 1000) return waVersion;
    try {
      const res = await withTimeout(
        fetchLatestBaileysVersion(),
        VERSION_TIMEOUT_MS,
        'جلب إصدار واتساب أخد وقت أطول من الحد'
      );
      if (res && Array.isArray(res.version) && res.version.length === 3) {
        waVersion = res.version;
        waVersionAt = Date.now();
        console.log(`  إصدار واتساب ويب: ${waVersion.join('.')}`);
        return waVersion;
      }
      throw new Error('رد غير متوقع من fetchLatestBaileysVersion');
    } catch (err) {
      if (!waVersion) waVersion = FALLBACK_VERSION;
      // بنسجّل وقت النسخة الاحتياطية كمان: قبل كده كان بيتحط صفر، فكل محاولة
      // اتصال كانت بتعيد الجلب وتقدر تعلّق من الأول
      waVersionAt = Date.now();
      console.warn(`  مش قادر أجيب آخر إصدار واتساب — هستخدم ${waVersion.join('.')}:`, err.message);
      return waVersion;
    }
  }

  /** خطة صاحب الرقم — الأوامر المدفوعة بتتحكم بيها. */
  function planOf(sessionId) {
    try {
      const row = getDb()
        .prepare('SELECT u.plan AS plan FROM wa_sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?')
        .get(sessionId);
      return (row && row.plan) || 'free';
    } catch {
      return 'free';
    }
  }

  // sessionId -> { sock, state: 'connecting' | 'connected', phone }
  const active = new Map();
  // sessionId -> { timer, attempt }  إعادة محاولة مجدولة
  const retries = new Map();
  // عدد المرات اللي الجلسة فشلت فيها ورا بعض — بترجع صفر أول ما تتصل
  const failures = new Map();
  let syncing = false;

  /**
   * connect() بسقف على **التجهيز** (سوكيت + مستمعين)، مش على الاتصال نفسه.
   * لو التجهيز علّق، بنلغي مكان المحاولة دي في active عشان محاولة تانية تقدر
   * تبدأ — وإلا الجلسة تفضل عالقة في active ومحدش بيعيد اتصالها.
   *
   * الإلغاء مقصور على الـentry اللي المحاولة دي عملته: محاولة قديمة فشلت بعد
   * ما واحدة أحدث خدت المكان ممنوع تمسح الجديدة.
   */
  async function connectBounded(session) {
    const promise = connect(session);
    // connect() بتعمل active.set قبل أول await، فالـentry هنا هو بتاعنا
    const mine = active.get(session.id) || null;
    try {
      return await withTimeout(
        promise,
        CONNECT_TIMEOUT_MS,
        `تجهيز الاتصال أخد وقت أطول من ${Math.round(CONNECT_TIMEOUT_MS / 1000)} ثانية`
      );
    } catch (err) {
      if (mine && active.get(session.id) === mine && mine.state === 'connecting') {
        cancelEntry(session.id, mine, 'تجهيز الاتصال علّق — بنسيب المكان لمحاولة تانية');
      }
      throw err;
    }
  }

  function scheduleReconnect(session, attempt) {
    if (retries.has(session.id)) return;
    // 2، 4، 8، 16، 32، وبعدها 60 ثانية كحد أقصى
    const delay = Math.min(60000, 2000 * 2 ** Math.max(0, attempt - 1));
    const timer = setTimeout(() => {
      retries.delete(session.id);
      connectBounded(session).catch((err) => console.error('  فشل إعادة تشغيل جلسة:', err.message));
    }, delay);
    timer.unref?.();
    retries.set(session.id, { timer, attempt });
    console.log(`  ↻ ${session.label} هنحاول تاني بعد ${Math.round(delay / 1000)} ثانية`);
  }

  /**
   * بيلغي اتصال جلسة: بيعلّم إنه ملغي، بيقفل السوكيت، وبيشيل مكانه في active.
   * اللي جوه connect() بيتأكد بعد كل await إنه لسه هو صاحب المكان وإنه مش ملغي،
   * فالاتصال القديم ما يقدرش يكمل ويكتب ملفات بعد ما الجلسة تتشال.
   */
  function cancelEntry(id, entry, reason) {
    if (!entry) return;
    entry.cancelled = true;
    entry.state = 'cancelled';
    try {
      entry.sock?.end?.(undefined);
    } catch {
      /* مقفول أصلًا */
    }
    if (active.get(id) === entry) active.delete(id);
    console.log(`  (قفلنا ${entry.label || id}${reason ? ' — ' + reason : ''})`);
  }

  async function connect(session) {
    // حساب اتشال من المنصة: مفيش أي كتابة على الديسك ولا اتصال
    if (stopIfDeleted(session.id)) {
      console.log(`  تخطي ${session.label}: الجلسة اتشالت من المنصة`);
      return;
    }
    const dir = sessionDir(session.id);
    if (!fs.existsSync(dir)) {
      console.log(`  تخطي ${session.label}: ملفات الجلسة مش موجودة في ${dir}`);
      return;
    }
    // اتصال قديم لسه شايل المكان: لو ملغي بنقفله ونشيله، ولو شغال فعلًا بنسيب
    const prev = active.get(session.id);
    if (prev) {
      if (!prev.cancelled) return;
      cancelEntry(session.id, prev, 'اتلغى قبل المحاولة الجديدة');
    }
    if (retries.has(session.id)) return;

    const entry = {
      sock: null,
      state: 'connecting',
      cancelled: false,
      // إمتى بدأ التجهيز — الحارس بيقيس عليه الجلسات العالقة
      connectingSince: Date.now(),
      label: session.label,
      phone: session.phone,
      // ids الرسايل اللي البوت نفسه بعتها — عشان ما يردّش على ردّه
      selfBudget: makeSelfBudget(),
    };
    active.set(session.id, entry);

    /**
     * لسه إحنا الاتصال الشرعي للجلسة دي؟ بنتنادى بعد كل await مهم.
     * لو الجلسة اتشالت أو حد تاني خد مكانا: بنلغي ونقفل، وبنسيب أي كتابة جاية.
     */
    const alive = () => {
      if (entry.cancelled || active.get(session.id) !== entry) return false;
      if (!sessionDeleted(session.id)) return true;
      cancelEntry(session.id, entry, 'الجلسة اتشالت من المنصة');
      cleanupDeletedSession(session.id);
      return false;
    };

    // الموقع بيسيب السوكيت مفتوح ~1.5 ثانية بعد الربط قبل ما يسلّم الجلسة للبوت.
    // لو دخلنا في اللحظة دي بيبقى فيه سوكيتين على نفس ملفات الاعتماد.
    const handoff = 4000 - (Date.now() - Number(session.linked_at || 0));
    if (handoff > 0) {
      console.log(`  ⏳ ${session.label} اتـربط لسه — هستنى ${Math.ceil(handoff / 1000)} ثانية لحد ما الموقع يسلّم`);
      await new Promise((resolve) => setTimeout(resolve, handoff));
      // الموقع كان ممكن يمسح المجلد واحنا مستنيين
      if (!alive()) return;
    }
    try {
      const { state, saveCreds } = await useMultiFileAuthState(dir);
      // useMultiFileAuthState بتعمل المجلد لو مش موجود — بنتأكد بعدها
      if (!alive()) return;
      // أي كتابة على مفاتيح الجلسة بعد الحذف بترجّع المجلد، فبنمنعها من هنا
      const keysSet = state.keys.set.bind(state.keys);
      state.keys.set = async (...args) => {
        if (entry.cancelled || sessionDeleted(session.id)) return undefined;
        return keysSet(...args);
      };
      const version = await latestVersion();
      if (!alive()) return;
      const sock = makeWASocket({
        auth: state,
        version,
        printQRInTerminal: false,
        // نفس الهوية المحفوظة للجلسة — زي اللي الموقع قدّمها وقت الاقتران
        browser: resolveBrowser({ dir, phase: 'connect', Browsers, onWarn: (msg) => console.warn('  ⚠', msg) }),
      });

      entry.sock = sock;
      // جلسة اتشالت أو اتصال تاني خد المكان في نفس اللحظة: بنقفل السوكيت ده
      if (!alive()) return;
      // ملفات الاعتماد مش بتتكتب لحساب اتشال (saveCreds بتنشئ المجلد من تاني)
      sock.ev.on('creds.update', async () => {
        if (entry.cancelled || sessionDeleted(session.id)) return;
        try {
          await saveCreds();
        } catch (err) {
          console.error(`  مش قادر أحفظ اعتماد ${session.label}:`, err.message);
        }
      });

      // رفض المكالمات لو صاحب الرقم شغّل .anticall
      sock.ev.on('call', async (calls) => {
        if (!prefs.get(session.id).anticall) return;
        for (const call of calls || []) {
          if (call.status !== 'offer') continue;
          try {
            await sock.rejectCall(call.id, call.from);
            await sock.sendMessage(call.from, { text: 'مش برد على المكالمات — ابعت رسالة.' });
          } catch (err) {
            console.log(`  (مش قادر أرفض المكالمة: ${err.message})`);
          }
        }
      });

      sock.ev.on('connection.update', (update) => {
        if (update.connection === 'open') {
          // جلسة اتشالت أو اتصال تاني خد المكان: بنقفل ومش بنكمل
          if (!alive()) return;
          entry.state = 'connected';
          failures.delete(session.id);
          console.log(`  ✓ ${session.label} (+${session.phone}) متصل`);
          status.markConnected(session.id, session.phone);
          // نجيب اسم القناة في الخلفية مرة واحدة عشان الردود ما تستناش نت
          forward.warmUp(sock).catch(() => {});
        }
        if (update.connection === 'close') {
          const code =
            update.lastDisconnect && update.lastDisconnect.error && update.lastDisconnect.error.output
              ? update.lastDisconnect.error.output.statusCode
              : null;
          // 401 = الجهاز اتفصل من الموبايل: إعادة المحاولة مش هتنجح
          const loggedOut = code === 401;
          // لو فيه سوكيت أحدث لنفس الجلسة، الإغلاق ده قديم ومينفعش يمسح الجديد
          if (active.get(session.id) !== entry) {
            console.log(`  (اتجاهل إغلاق قديم لـ ${session.label})`);
            return;
          }
          // الجلسة اتشالت من المنصة: بنلغي الاتصال ده وننضّف، ومفيش إعادة محاولة
          if (sessionDeleted(session.id)) {
            cancelEntry(session.id, entry, 'الجلسة اتشالت من المنصة');
            cleanupDeletedSession(session.id);
            return;
          }
          entry.state = 'disconnected';
          active.delete(session.id);
          console.log(
            `  × ${session.label} انقطع${code ? ` (كود ${code})` : ''}${loggedOut ? ' — الجهاز اتفصل من الموبايل' : ''}`
          );
          status.markDisconnected(session.id, loggedOut ? 'الجهاز اتفصل من الموبايل' : 'الاتصال اتقفل');
          if (loggedOut) {
            // الجهاز اتفصل من الموبايل: بنعلّم الجلسة في قاعدة البيانات كمان،
            // وإلا sync() هيعيد تشغيلها كل 20 ثانية على الفاضي
            // لو الجلسة اتشالت من المنصة في نفس اللحظة، ما نرجّعهاش 'disconnected'
            if (!sessionDeleted(session.id)) markSessionDisconnected(session.id, 'الجهاز اتفصل من الموبايل');
            return;
          }
          // جلسة اتشالت من المنصة: مفيش إعادة محاولة ولا مجلد جديد
          const attempt = (failures.get(session.id) || 0) + 1;
          failures.set(session.id, attempt);
          scheduleReconnect(session, attempt);
        }
      });

      /** id كل رسالة البوت بيبعتها بيتسجل متعالج — فمش هتتحوّل لأمر لما ترجع له */
      const rememberSent = (sent) => {
        const id = sent && sent.key && sent.key.id;
        if (id) seen.add(seenKey(session.id, sent.key.remoteJid, id));
      };

      /**
       * رسالة «مشاهدة مرة واحدة»: لو الحفظ مفتوح للرقم ده بننزّلها، بنحفظها في
       * data/viewonce/<id>/، ونبعتها لشات «الرسائل لنفسي» بنفس نوعها.
       * أي فشل (تنزيل، ديسك، إرسال) بيتسجل وخلاص — البوت ما بيقعش.
       */
      async function handleViewOnce({ msg, kind, media }) {
        const sdir = sessionDir(session.id);
        if (!viewOnce.isViewOnceOn(sdir)) {
          console.log(`  (مشاهدة مرة واحدة اتخطّت — الحفظ مقفول لـ ${session.label})`);
          return;
        }
        if (typeof downloadMediaMessage !== 'function') {
          console.log('  (مشاهدة مرة واحدة اتخطّت — المكتبة المسطّبة مفيهاش downloadMediaMessage)');
          return;
        }
        const declared = viewOnce.mediaSize(media);
        if (declared > viewOnce.MAX_BYTES) {
          console.log(
            `  (مشاهدة مرة واحدة اتخطّت — حجمها ${Math.round(declared / 1048576)} ميجا أكبر من الحد) — ${session.label}`
          );
          return;
        }

        let buffer;
        try {
          buffer = await downloadMediaMessage(
            msg,
            'buffer',
            {},
            { reuploadRequest: sock.updateMediaMessage, logger: quietLogger }
          );
        } catch (err) {
          console.error(`  مش قادر أنزّل رسالة مشاهدة مرة واحدة (${session.label}):`, err.message);
          return;
        }
        if (!buffer || !buffer.length) {
          console.error(`  تنزيل رسالة مشاهدة مرة واحدة رجع فاضي (${session.label})`);
          return;
        }
        if (buffer.length > viewOnce.MAX_BYTES) {
          console.log(`  (مشاهدة مرة واحدة اتخطّت بعد التنزيل — الحجم أكبر من الحد) — ${session.label}`);
          return;
        }

        let file;
        try {
          file = viewOnce.saveMedia({
            sessionId: session.id,
            // اسم الملف برقم الحساب اللي وصلت عليه الميديا (مش رقم اللي بعتها)
            phone: session.phone,
            messageId: msg.key && msg.key.id,
            kind,
            mimetype: media.mimetype,
            buffer,
          });
        } catch (err) {
          console.error(`  مش قادر أحفظ رسالة مشاهدة مرة واحدة (${session.label}):`, err.message);
          return;
        }

        const me = (state.creds && state.creds.me) || {};
        const target = me.id ? bareJid(me.id) : null;
        if (!target) {
          console.error(`  محفوظة على الديسك بس مفيش رقم للحساب عشان أبعت لنفسي (${session.label}): ${file}`);
          return;
        }

        try {
          const content =
            kind === 'audio'
              ? { audio: buffer, mimetype: media.mimetype || 'audio/ogg', ptt: !!media.ptt }
              : { [kind]: buffer, caption: viewOnce.CAPTION };
          const sent = await sock.sendMessage(target, content);
          rememberSent(sent);
          console.log(`  ✓ مشاهدة مرة واحدة اتحفظت واتبعتت لنفسي (${session.label}): ${path.basename(file)}`);
        } catch (err) {
          console.error(`  محفوظة على القرص بس مش قادر أبعتا (${session.label}):`, err.message, file);
        }
      }

      sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') {
          // تشخيص من غير أي رقم: حالة وصلت بنوع تاني (غالبًا append بعد إعادة اتصال)
          // واتخطّت. لو السطر ده مش بيظهر خالص يبقى الحدث أصلاً مش واصل للبوت.
          if ((messages || []).some((m) => m && m.key && m.key.remoteJid === 'status@broadcast')) {
            console.log(`  الحالات: حدث حالة وصل بنوع «${type}» واتخطّى (المشاهدة على notify بس)`);
          }
          return;
        }
        for (const msg of messages) {
          if (!msg.message || !msg.key) continue;

          // استيكر بصوت وصل؟ بنحفظ بايتاته بالرقم جوه الجلسة والشات عشان .resend
          // يقدر يبعته زي ما وصل — الردود بتيجي بصورة الاستيكر بس من غير الصوت
          try {
            soundSticker.rememberIncoming(msg, { session: session.id, chat: msg.key.remoteJid });
          } catch {
            /* مش مشكلة: .resend بيقول إن مفيش بايتات لو الحفظ فشل */
          }
          const jid = msg.key.remoteJid;
          if (!jid) continue;

          // الرسالة دي اتعالجت قبل كده (نفس الـ id)؟ متعالجة مرة واحدة بس —
          // وده بيغطي ردود البوت نفسه لو رجعت له، فمفيش سلسلة
          if (seen.has(seenKey(session.id, jid, msg.key.id))) continue;

          // حالات واتساب (ستوري): مش أوامر — بتروح لمدير الحالات وبس، والباقي بيتخطّى
          if (jid === 'status@broadcast') {
            seen.add(seenKey(session.id, jid, msg.key.id));
            await autoStatus.handle({
              sock,
              msg,
              download: downloadMediaMessage,
              onLog: (line) => console.log(`  ${line} (${session.label})`),
            });
            continue;
          }

          // صاحب الرقم نفسه: في الجروبات المرسل بيبقى في participant،
          // وفي الشات الفردي الرسالة نفسها هي الحساب
          const mine = selfJids(sock, state.creds);
          const senderJid = bareJid(msg.key.participant || msg.key.participantAlt || '');
          // fromSelf = الرسالة جاية من رقم البوت نفسه (صاحب الحساب)، مش من حد تاني
          const fromSelf = !!msg.key.fromMe && (!senderJid || mine.has(senderJid));
          if (msg.key.fromMe) {
            // أوامر صاحب الرقم مقبولة من أي شات (جروبات كمان)، بس من حسابه هو بس
            if (!fromSelf) continue;
          }

          // شخص مكسوم: البوت بيتجاهله خالص — مفيش رد ولا حراس ولا أوامر.
          // بنسأل على كل أشكال المرسل (الرقم والـLID) عشان الكتم ما يتلفش حواليه.
          // المطوّر مستثنى عشان المنصة ما تقفلش على نفسها لو رقمه اتكتم بالغلط.
          const mutedForms = new Set(senderJids(msg).map((form) => userOf(form)).filter(Boolean));
          if (fromSelf) {
            // رسالة من حساب الجلسة نفسه: المرسل هو صاحب الرقم مش الشات
            for (const own of accountJids(sock)) {
              const num = userOf(own);
              if (num) mutedForms.add(num);
            }
          } else if (!jid.endsWith('@g.us')) {
            // في الخاص مفيش participant: اللي بيبعت هو الشات نفسه
            const num = userOf(jid);
            if (num) mutedForms.add(num);
          }
          if (mutedForms.size && mute.isMuted(session.id, [...mutedForms]) && !isDeveloperNumber({ sock, session, fromSelf })) {
            seen.add(seenKey(session.id, jid, msg.key.id));
            continue;
          }

          // حراس الجروبات كلهم من هنا: منع اللينكات، جهات الاتصال، منع الحذف،
          // الفلتر، والكتم. لو اتعالجت الرسالة هنا مش بتكمل للأوامر.
          const gate = await guards.intercept({ sock, msg, fromSelf });
          if (gate.skip) {
            seen.add(seenKey(session.id, jid, msg.key.id));
            continue;
          }

          // آخر صورة وآخر صوت لكل واحد — أمر .soundsticker بيجمع الاتنين
          mediaCache.remember(msg);
          topmembers.remember(msg);

          // منع الخاص: أي حد يبعت في الخاص بياخد رد واحد والبوت بيسيبه
          if (!jid.endsWith('@g.us') && !fromSelf && prefs.get(session.id).pmblocker) {
            const key = `pm:${session.id}:${bareJid(msg.key.participant || jid)}`;
            const last = pmNotified.get(key) || 0;
            if (Date.now() - last > 12 * 60 * 60 * 1000) {
              rememberNotice(pmNotified, key, 12 * 60 * 60 * 1000);
              await sock
                .sendMessage(jid, { text: 'البوت مش بيرد في الخاص — ابعته في جروب أو كلّم صاحب الرقم.' })
                .catch(() => null);
            }
            seen.add(seenKey(session.id, jid, msg.key.id));
            continue;
          }

          // AFK: لو حد منشن حد غايب أو رد عليه
          const afkMap = prefs.get(session.id).afk || {};
          if (Object.keys(afkMap).length) {
            const mentioned = (msg.message && msg.message.extendedTextMessage && msg.message.extendedTextMessage.contextInfo && msg.message.extendedTextMessage.contextInfo.mentionedJid) || [];
            const repliedTo = msg.message && msg.message.extendedTextMessage && msg.message.extendedTextMessage.contextInfo && msg.message.extendedTextMessage.contextInfo.participant;
            const targets = [...mentioned, repliedTo].filter(Boolean).map(bareJid);
            const hit = targets.find((t) => afkMap[t] && !(fromSelf && afkMap[t]));
            if (hit && !fromSelf) {
              const key = `afk:${session.id}:${hit}:${jid}`;
              if (Date.now() - (afkNotified.get(key) || 0) > 10 * 60 * 1000) {
                rememberNotice(afkNotified, key, 10 * 60 * 1000);
                await sock
                  .sendMessage(jid, { text: `@${bareJid(hit).split('@')[0]} ${afkMap[hit]}`, mentions: [hit] })
                  .catch(() => null);
              }
            }
          }

          // رسايل «مشاهدة مرة واحدة»: بتنحفظ قبل أي تعامل مع النص
          const opened = viewOnce.unwrapContent(msg.message);
          const kind = viewOnce.contentKind(opened.node, getContentType);
          const mediaKey = kind && Object.keys(viewOnce.KINDS).find((k) => viewOnce.KINDS[k] === kind);
          const media = mediaKey && opened.node ? opened.node[mediaKey] : null;
          // اللي هو نفسه يبعته مش «وارد» — بنحفظ اللي جاي من الناس بس
          if (!msg.key.fromMe && media && (opened.viewOnce || media.viewOnce === true)) {
            await handleViewOnce({ msg, kind, media });
          } else if (!msg.key.fromMe && opened.viewOnce) {
            console.log(`  (رسالة مشاهدة مرة واحدة من نوع مش مدعوم اتخطّت — ${session.label})`);
          }

          // البادئة ممكن تكون اتغيّرت بأمر .prefix
          const activePrefix = prefs.get(session.id).prefix || PREFIX;
          const text = extractText(msg.message).trim();

          // أي رسالة منك بترجّعك من الغياب (غير أمر .afk نفسه)
          const senderNow = bareJid(msg.key.participant || msg.key.remoteJid || '');
          const afkNow = prefs.get(session.id).afk || {};
          if (senderNow && afkNow[senderNow] && !text.startsWith(`${activePrefix}afk`)) {
            const next = { ...afkNow };
            delete next[senderNow];
            prefs.patch(session.id, { afk: next });
            await sock.sendMessage(jid, { text: 'رجعت 👋' }, { quoted: msg }).catch(() => null);
          }

          if (!text.startsWith(activePrefix)) continue;

          const [rawName, ...args] = text.slice(activePrefix.length).split(/\s+/);
          const command = commands.get((rawName || '').toLowerCase());
          if (!command) continue;
          // حد أمان لو الإرسال رجع من غير id وحصل لف — بيتحسب على الأوامر بس،
          // مش على كل رسالة من صاحب الرقم، وإلا ٨ رسايل عادية بتقفل أوامره
          if (fromSelf && !entry.selfBudget.allow()) continue;

          // أمر مقفول من صاحب الرقم بـ .disable
          if (prefs.isDisabled(session.id, command.name)) {
            await sock
              .sendMessage(
                jid,
                { text: `الأمر ${command.name} مقفول — افتحه بـ ${activePrefix}enable ${command.name}` },
                { quoted: msg }
              )
              .catch(() => null);
            continue;
          }

          // بنسجل الرسالة قبل التنفيذ عشان ما تتنفذش مرتين لو اتبعتت تاني
          seen.add(seenKey(session.id, jid, msg.key.id));

          // الرد بيرجع Promise: لو الإرسال فشل (اتصال مقفول مثلًا) بنسجّله
          // بدل ما يبقى unhandled rejection يوقّع العملية
          const reply = (body, options = {}) => {
            // مفيش رد يبدأ بالبادئة: لو رجع للبوت ما يبقاش أمر ونبدأ سلسلة
            const text = String(body == null ? '' : body);
            const safe = text.startsWith(PREFIX) ? '\u200b' + text : text;
            // سياق القناة (لو CHANNEL_FORWARD مفتوح) بيتحط هنا مرة واحدة،
            // فكل الأوامر — المنيو وغيره — بتاخده من غير ما تلمس أي ملف أمر.
            const contextInfo = forward.contextFor(sock);
            // أمر بيرد بصورة (المنيو): النص بيبقى الكابشن بتاعها
            const payload = options.image
              ? { image: options.image, caption: safe, ...(contextInfo ? { contextInfo } : {}) }
              : contextInfo
                ? { text: safe, contextInfo }
                : { text: safe };
            return sock
              .sendMessage(jid, payload, { quoted: msg })
              .then((sent) => {
                rememberSent(sent);
                return sent;
              })
              .catch((err) => {
                console.error('  مش قادر أبعت الرد:', err.message);
                return null;
              });
          };

          // مفتاح الحد اليومي والتهدئة: الجلسة + اللي بيبعت — مش الجلسة لوحدها،
          // عشان واحد في الجروب ما يستهلكش حد التنزيل بتاع صاحب الرقم
          const userKey = `${session.id}|${senderNow || jid}`;
          let slot = null;
          try {
            // بوابة الخطة: بتتقرأ وقت الأمر نفسه، فتغييرها من /admin بيسري على
            // الأمر اللي بعده على طول — من غير restart ولا إعادة اتصال.
            // planOf بترجع free لو القراءة فشلت، فالخطأ بيقفل البوابة مش بيفتحها.
            const required = command.plan || 'free';
            if (required !== 'free' && !meetsPlan(planOf(session.id), required)) {
              const tier = (PLANS[required] && PLANS[required].name) || 'الأعلى';
              reply(`الأمر ده في الخطة ${tier} — رقّي حسابك من الموقع الأول.`);
              continue;
            }

            // حد الاستخدام اليومي (التنزيلات مثلًا) — بيتقرأ من الخطة نفسها، لكل مستخدم
            if (command.quota) {
              const cap = limitForName(planOf(session.id), command.quota);
              const q = usage.check(userKey, command.quota, cap);
              if (!q.allowed) {
                reply(`خلصت حد التنزيل بتاع النهارده (${q.limit}) — بيرجع تاني بكرة، أو رقّي الخطة من الموقع.`);
                continue;
              }
            }

            // الأوامر التقيلة (ffmpeg/sharp/تنزيل): تهدئة لكل مرسل وسقف للتشغيل المتوازي
            if (heavy.isHeavy(command.name)) {
              const got = heavy.acquire(command.name, userKey);
              if (!got.ok) {
                reply(heavy.refusal(got));
                continue;
              }
              slot = got;
            }

            await command.run({ sock, msg, args, text, reply, commands, prefix: activePrefix, startedAt, dir, session, fromSelf });
            // العدّاد بيتزوّد بعد ما الأمر يتنفّذ فعلًا: الأمر المرفوض (خطة،
            // تهدئة، مقفول) أو اللي وقع بخطأ ما بيتحسبش عليه
            if (command.quota) usage.bump(userKey, command.quota);
          } catch (err) {
            console.error('  خطأ في الأمر:', command.name, err.message);
            reply('حصل خطأ وأنا بنفّذ الأمر، جرّب تاني.');
          } finally {
            if (slot) slot.release();
          }
        }
      });

      console.log(`  تشغيل ${session.label} (+${session.phone})…`);
    } catch (err) {
      // جلسة اتشالت في نص التشغيل: مفيش إعادة محاولة ومفيش كتابة حالة
      if (sessionDeleted(session.id)) {
        cancelEntry(session.id, entry, 'الجلسة اتشالت من المنصة');
        cleanupDeletedSession(session.id);
        return;
      }
      active.delete(session.id);
      status.markDisconnected(session.id, err.message);
      const attempt = (failures.get(session.id) || 0) + 1;
      failures.set(session.id, attempt);
      scheduleReconnect(session, attempt);
      throw err;
    }
  }

  // يزامن قائمة الأرقام المتصلة مع اللي شغال فعليًا
  async function sync() {
    if (syncing) return; // دورة واحدة في نفس الوقت
    syncing = true;
    try {
      const linked = listLinked();
      const ids = new Set(linked.map((s) => s.id));

      for (const session of linked) {
        // اللي بيتصل أو مستني إعادة محاولة مش بنلمسه
        if (active.has(session.id) || retries.has(session.id)) continue;
        await connectBounded(session).catch((err) => console.error('  فشل تشغيل جلسة:', err.message));
      }

      for (const [id, waiting] of retries) {
        if (ids.has(id)) continue;
        clearTimeout(waiting.timer);
        retries.delete(id);
        failures.delete(id);
        cleanupDeletedSession(id);
        console.log('  وقفنا إعادة محاولة جلسة اتشالت من المنصة:', id);
      }

      for (const [id, entry] of active) {
        if (ids.has(id)) continue;
        // اتصال جلسة اتشالت: بنلغيه ونقفل سوكيته، وبعدها ننضّف مجلدها
        cancelEntry(id, entry, 'الجلسة اتشالت من المنصة');
        failures.delete(id);
        cleanupDeletedSession(id);
        console.log('  وقفنا جلسة اتشالت من المنصة:', id);
      }
    } finally {
      syncing = false;
    }
  }

  await sync();
  setInterval(() => {
    sync().catch((err) => console.error('  فشل تزامن الجلسات:', err && err.message ? err.message : err));
  }, 20 * 1000);

  // نبضة كل ٣٠ ثانية: من غيرها "متصل الآن" في لوحة التحكم تبقى حالة قديمة.
  // بتروح بس للجلسات المفتوحة فعلًا — السوكيت اللي لسه بيتصل مش "متصل".
  setInterval(() => {
    for (const [id, entry] of active) {
      if (entry.state !== 'connected' || !entry.sock) continue;
      const phone =
        entry.sock.user && entry.sock.user.id ? String(entry.sock.user.id).split(':')[0] : entry.phone;
      status.markConnected(id, phone);
    }
  }, 30 * 1000).unref?.();

  // حارس السوكيت الصامت: جلسة فضلت في «بتتصل» أطول من ٣ دقايق من غير open ولا
  // close عمرها ما هترجع لوحدها (sync بتتخطى أي جلسة في active). بنلغيها بنفس
  // المسار المحمي، فدورة sync الجاية تفتحها من جديد.
  const STUCK_CHECK_MS = 60 * 1000;
  const STUCK_CONNECTING_MS = 3 * 60 * 1000;
  setInterval(() => {
    if (syncing) return; // sync شغالة دلوقتي: مش بنلمس active في نفس الوقت
    const now = Date.now();
    for (const [id, entry] of active) {
      if (!entry || entry.cancelled || entry.state !== 'connecting') continue;
      const since = Number(entry.connectingSince) || 0;
      if (!since || now - since < STUCK_CONNECTING_MS) continue;
      // مسار محمي: بنلغي الـentry اللي شفناه بس، ومش بنلمس أي حاجة أحدث منه
      if (active.get(id) !== entry) continue;
      console.log(
        `  ⏱ ${entry.label || id} عالقة في الاتصال من ${Math.round((now - since) / 1000)} ثانية — بنلغيها عشان إعادة المحاولة تفتحها`
      );
      cancelEntry(id, entry, 'عالقة في الاتصال — الحارس بيعيد المحاولة');
    }
  }, STUCK_CHECK_MS).unref?.();

  const count = getDb().prepare("SELECT COUNT(*) AS n FROM wa_sessions WHERE status = 'linked'").get().n;
  if (!count) console.log('  مفيش أرقام مربوطة دلوقتي — البوت هيستنى أي رقم جديد من الموقع.');
}

start().catch((err) => {
  console.error('فشل تشغيل البوت:', err);
  process.exit(1);
});
