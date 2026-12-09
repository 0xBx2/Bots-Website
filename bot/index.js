'use strict';

/**
 * بوت حَيدرة — العملية اللي بتشغّل الأوامر على الأرقام المربوطة.
 * بيقرأ الجلسات من نفس قاعدة بيانات الموقع (data/haydra.db) وملفات الاعتماد من sessions/،
 * وبيتابع الجديد كل 20 ثانية عشان أي رقم تربطه من الموقع يشتغل من غير restart.
 *
 * التشغيل: npm run bot
 */

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { initDb, getDb } = require('../lib/db');
const { listLinked, sessionDir, markDisconnected: markSessionDisconnected } = require('../lib/session-store');
const status = require('../lib/session-status');
const { resolveBrowser } = require('../lib/browser-identity');
const viewOnce = require('../lib/view-once');
const { PLANS, meetsPlan } = require('../lib/plans');

const PREFIX = process.env.BOT_PREFIX || '.';
const startedAt = Date.now();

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

function banner() {
  const name = ['HAY', 'DRA'].join('');
  console.log(`
  ╔════════════════════════════════════════════╗
     ${name}  ·  BOT RUNTIME  v1
     © 2026 ${name} — All rights reserved
     github.com/0xBx2
  ╚════════════════════════════════════════════╝
`);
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
 * حد أمان للرسايل اللي بتيجي من نفس الحساب: لو الإرسال رجع من غير id
 * (أو حصل أي لف غريب) البوت ما يفضلش يرد على نفسه بلا نهاية.
 */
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
  initDb(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'haydra.db'));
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
      const res = await fetchLatestBaileysVersion();
      if (res && Array.isArray(res.version) && res.version.length === 3) {
        waVersion = res.version;
        waVersionAt = Date.now();
        console.log(`  إصدار واتساب ويب: ${waVersion.join('.')}`);
        return waVersion;
      }
      throw new Error('رد غير متوقع من fetchLatestBaileysVersion');
    } catch (err) {
      if (!waVersion) waVersion = FALLBACK_VERSION;
      waVersionAt = 0;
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

  function scheduleReconnect(session, attempt) {
    if (retries.has(session.id)) return;
    // 2، 4، 8، 16، 32، وبعدها 60 ثانية كحد أقصى
    const delay = Math.min(60000, 2000 * 2 ** Math.max(0, attempt - 1));
    const timer = setTimeout(() => {
      retries.delete(session.id);
      connect(session).catch((err) => console.error('  فشل إعادة تشغيل جلسة:', err.message));
    }, delay);
    timer.unref?.();
    retries.set(session.id, { timer, attempt });
    console.log(`  ↻ ${session.label} هنحاول تاني بعد ${Math.round(delay / 1000)} ثانية`);
  }

  async function connect(session) {
    const dir = sessionDir(session.id);
    if (!fs.existsSync(dir)) {
      console.log(`  تخطي ${session.label}: ملفات الجلسة مش موجودة في ${dir}`);
      return;
    }
    // المكان بيتحجز قبل أي await: عمرها ما يبقى فيه اتصالين على نفس ملفات الاعتماد
    if (active.has(session.id) || retries.has(session.id)) return;

    const entry = {
      sock: null,
      state: 'connecting',
      phone: session.phone,
      // ids الرسايل اللي البوت نفسه بعتها — عشان ما يردّش على ردّه
      sentIds: new Set(),
      selfBudget: makeSelfBudget(),
    };
    active.set(session.id, entry);

    // الموقع بيسيب السوكيت مفتوح ~1.5 ثانية بعد الربط قبل ما يسلّم الجلسة للبوت.
    // لو دخلنا في اللحظة دي بيبقى فيه سوكيتين على نفس ملفات الاعتماد.
    const handoff = 4000 - (Date.now() - Number(session.linked_at || 0));
    if (handoff > 0) {
      console.log(`  ⏳ ${session.label} اتـربط لسه — هستنى ${Math.ceil(handoff / 1000)} ثانية لحد ما الموقع يسلّم`);
      await new Promise((resolve) => setTimeout(resolve, handoff));
    }
    try {
      const { state, saveCreds } = await useMultiFileAuthState(dir);
      const version = await latestVersion();
      const sock = makeWASocket({
        auth: state,
        version,
        printQRInTerminal: false,
        // نفس الهوية المحفوظة للجلسة — زي اللي الموقع قدّمها وقت الاقتران
        browser: resolveBrowser({ dir, phase: 'connect', Browsers, onWarn: (msg) => console.warn('  ⚠', msg) }),
      });

      entry.sock = sock;
      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', (update) => {
        if (update.connection === 'open') {
          entry.state = 'connected';
          failures.delete(session.id);
          console.log(`  ✓ ${session.label} (+${session.phone}) متصل`);
          status.markConnected(session.id, session.phone);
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
          entry.state = 'disconnected';
          active.delete(session.id);
          console.log(`  × ${session.label} انقطع${loggedOut ? ' (الجهاز اتفصل من الموبايل)' : ''}`);
          status.markDisconnected(session.id, loggedOut ? 'الجهاز اتفصل من الموبايل' : 'الاتصال اتقفل');
          if (loggedOut) {
            // الجهاز اتفصل من الموبايل: بنعلّم الجلسة في قاعدة البيانات كمان،
            // وإلا sync() هيعيد تشغيلها كل 20 ثانية على الفاضي
            markSessionDisconnected(session.id, 'الجهاز اتفصل من الموبايل');
            return;
          }
          const attempt = (failures.get(session.id) || 0) + 1;
          failures.set(session.id, attempt);
          scheduleReconnect(session, attempt);
        }
      });

      /** بنسجل id كل رسالة البوت بيبعتها عشان ما يردّش عليها لما ترجع له */
      const rememberSent = (sent) => {
        const id = sent && sent.key && sent.key.id;
        if (!id) return;
        entry.sentIds.add(id);
        if (entry.sentIds.size > 200) entry.sentIds.delete(entry.sentIds.values().next().value);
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
        if (type !== 'notify') return;
        for (const msg of messages) {
          if (!msg.message || !msg.key) continue;
          const jid = msg.key.remoteJid;
          if (!jid) continue;

          // رد البوت نفسه لو رجع له echo: متجاهل بالـ id
          if (msg.key.id && entry.sentIds.has(msg.key.id)) continue;

          // صاحب الرقم نفسه: في الجروبات المرسل بيبقى في participant،
          // وفي الشات الفردي الرسالة نفسها هي الحساب
          const mine = selfJids(sock, state.creds);
          const senderJid = bareJid(msg.key.participant || msg.key.participantAlt || '');
          // fromSelf = الرسالة جاية من رقم البوت نفسه (صاحب الحساب)، مش من حد تاني
          const fromSelf = !!msg.key.fromMe && (!senderJid || mine.has(senderJid));
          if (msg.key.fromMe) {
            // أوامر صاحب الرقم مقبولة من أي شات (جروبات كمان)، بس من حسابه هو بس
            if (!fromSelf) continue;
            // حد أمان لو الإرسال رجع من غير id وحصل لف
            if (!entry.selfBudget.allow()) continue;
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

          const text = extractText(msg.message).trim();
          if (!text.startsWith(PREFIX)) continue;

          const [rawName, ...args] = text.slice(PREFIX.length).split(/\s+/);
          const command = commands.get((rawName || '').toLowerCase());
          if (!command) continue;

          // الرد بيرجع Promise: لو الإرسال فشل (اتصال مقفول مثلًا) بنسجّله
          // بدل ما يبقى unhandled rejection يوقّع العملية
          const reply = (body) =>
            sock
              .sendMessage(jid, { text: body }, { quoted: msg })
              .then((sent) => {
                rememberSent(sent);
                return sent;
              })
              .catch((err) => {
                console.error('  مش قادر أبعت الرد:', err.message);
                return null;
              });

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
            await command.run({ sock, msg, args, text, reply, commands, prefix: PREFIX, startedAt, dir, session, fromSelf });
          } catch (err) {
            console.error('  خطأ في الأمر:', command.name, err.message);
            reply('حصل خطأ وأنا بنفّذ الأمر، جرّب تاني.');
          }
        }
      });

      console.log(`  تشغيل ${session.label} (+${session.phone})…`);
    } catch (err) {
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
        await connect(session).catch((err) => console.error('  فشل تشغيل جلسة:', err.message));
      }

      for (const [id, waiting] of retries) {
        if (ids.has(id)) continue;
        clearTimeout(waiting.timer);
        retries.delete(id);
        failures.delete(id);
        console.log('  وقفنا إعادة محاولة جلسة اتشالت من المنصة:', id);
      }

      for (const [id, entry] of active) {
        if (ids.has(id)) continue;
        try {
          entry.sock?.end?.(undefined);
        } catch {
          /* مقفول أصلًا */
        }
        active.delete(id);
        failures.delete(id);
        status.markDisconnected(id, 'الجلسة اتشالت من المنصة');
        console.log('  وقفنا جلسة اتشالت من المنصة:', id);
      }
    } finally {
      syncing = false;
    }
  }

  await sync();
  setInterval(sync, 20 * 1000);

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

  const count = getDb().prepare("SELECT COUNT(*) AS n FROM wa_sessions WHERE status = 'linked'").get().n;
  if (!count) console.log('  مفيش أرقام مربوطة دلوقتي — البوت هيستنى أي رقم جديد من الموقع.');
}

start().catch((err) => {
  console.error('فشل تشغيل البوت:', err);
  process.exit(1);
});
