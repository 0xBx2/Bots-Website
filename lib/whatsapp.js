'use strict';

const fs = require('fs');
const path = require('path');
const { VIEWONCE_DIR } = require('./view-once');
const { EventEmitter } = require('events');
const { resolveBrowser } = require('./browser-identity');

// نفس النافذة اللي scripts/pair-check.js استخدمها لما الاقتران نجح فعلًا.
// واتساب نفسه بيقفل السوكيت بعد ~160 ثانية (408 "QR refs attempts ended")،
// فمفيش فايدة من نافذة أطول من كده: الكود بيموت مع السوكيت.
const CODE_TTL_MS = 1000 * 150;

// واتساب بيرفض طلب كود الاقتران بـ bad-request لو اسم نظام التشغيل في
// companion_platform_display مش معروف (جرّبنا 'Haydra' واترفض). الهوية بقت
// بتيجي من المكتبة نفسها، وبتتحفظ لكل جلسة في lib/browser-identity.js عشان
// الموقع والبوت يقدّموا نفس الجهاز في كل اتصال.

// إصدار واتساب ويب لازم يتجاب من واتساب نفسه (fetchLatestBaileysVersion).
// إصدار المكتبة الافتراضي قديم، و buildHash اللي بيتبعت في التسجيل بيتحسب
// من الإصدار ده، فالسيرفر مش بيعرف الجهاز وقت الاقتران. ده الفرق الوحيد
// اللي كان بين الموقع والسكربت اللي اشتغل.
const FALLBACK_VERSION = [2, 3000, 1058000251];
const VERSION_TTL_MS = 6 * 60 * 60 * 1000; // نعيد الجلب كل 6 ساعات
const VERSION_FETCH_TIMEOUT_MS = 5000;

// كود اقتران ثابت بدل الكود العشوائي بتاع واتساب. لازم 8 حروف أو أرقام بالظبط
// (المكتبة نفسها بترفض أي طول تاني)، وأي قيمة غلط بترجع للكود العشوائي عشان
// إعداد غلط في .env ما يكسرش الاقتران.
//
// الأبجدية مهمة: الكود بيتحول لمفتاح (PBKDF2 على النص زي ما هو) والموبايل بيقرا
// الكود اللي المستخدم بيكتبه بنفسه، فلازم الحروف تكون من نفس أبجدية أكواد
// واتساب: 1-9 و A-Z بدون I/L/O/U. أي حرف برّه الأبجدية دي (زي الصفر) بيخلي
// الموبايل يشتق مفتاح مختلف ويرد «حصل خطأ وأنا بحاول أربط» — ده اللي حصل مع
// HAYDRA00 اللي فيه صفرين.
const PAIR_CODE_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTVWXYZ';
const PAIR_CODE_RE = /^[A-Za-z0-9]{8}$/;
const DEFAULT_PAIR_CODE = 'HAYDRA99';

let pairCodeCache = null;
function customPairCode() {
  const raw = process.env.PAIR_CODE === undefined ? DEFAULT_PAIR_CODE : String(process.env.PAIR_CODE).trim();
  if (pairCodeCache && pairCodeCache.raw === raw) return pairCodeCache.code;
  let code = null;
  if (!raw) {
    console.warn('[wa] PAIR_CODE فاضي — هستخدم الكود العشوائي من واتساب');
  } else if (!PAIR_CODE_RE.test(raw)) {
    console.warn(`[wa] PAIR_CODE «${raw}» مش 8 حروف أو أرقام — هستخدم الكود العشوائي من واتساب`);
  } else {
    code = raw.toUpperCase();
    const bad = [...new Set(code.split('').filter((ch) => !PAIR_CODE_ALPHABET.includes(ch)))];
    if (bad.length) {
      console.warn(
        `[wa] PAIR_CODE «${raw}» فيه حروف واتساب ما بيقبلهاش (${bad.join(' ')}) — المسموح: ${PAIR_CODE_ALPHABET}. هستخدم الكود العشوائي`
      );
      code = null;
    } else if (code !== raw) {
      console.warn(`[wa] PAIR_CODE «${raw}» فيه حروف صغيرة — بنبعته ${code}`);
    }
  }
  pairCodeCache = { raw, code };
  return code;
}

/** يشيل أي حاجة غير الأرقام من رقم المستخدم، وبعدها بادئة 00 الدولية. */
function normalizePhone(raw) {
  let digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  return digits;
}

/** واتساب بيطلب الرقم بالصيغة الدولية: من غير + ومن غير 0 في الأول. */
function isValidPhone(digits) {
  return /^[1-9]\d{7,14}$/.test(digits);
}

function randomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 8; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out.slice(0, 4) + '-' + out.slice(4);
}

/**
 * مدير جلسات واتساب.
 * بيستخدم مكتبة haydraxbaileys لو متسطبة، ولو مش موجودة (أو WHATSAPP_MOCK=1)
 * بيرجع كود اقتران تجريبي عشان الواجهة تشتغل من غير اتصال حقيقي.
 */
class WhatsAppManager extends EventEmitter {
  constructor({ dir, mock = false, autoLinkSeconds = 0 }) {
    super();
    this.dir = dir;
    this.forceMock = mock;
    this.autoLinkSeconds = autoLinkSeconds;
    this.sockets = new Map();
    this.lib = null;
    this.libError = null;
    this.version = null;
    this.versionAt = 0;
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }

  get mock() {
    return this.forceMock || !this.lib;
  }

  /**
   * سبب إظهار شريط "وضع تجريبي" في الواجهة، أو null لو مفيش سبب.
   * - 'env': WHATSAPP_MOCK=1 صريح.
   * - 'lib': جرّبنا نحمّل المكتبة وفشلنا.
   * لسه ما حاولناش نحمّل حاجة = مفيش شريط (التحميل بيحصل عند أول طلب اقتران).
   */
  get mockReason() {
    if (this.forceMock) return 'env';
    if (this.lib) return null;
    if (this.libError) return 'lib';
    return null;
  }

  /** تحميل المكتبة مرة واحدة (ESM dynamic import عشان تشتغل على Node 18+). */
  async load() {
    if (this.lib || this.forceMock) return;
    try {
      const mod = await import('haydraxbaileys');
      const makeWASocket = mod.default || mod.makeWASocket;
      if (typeof makeWASocket !== 'function') throw new Error('makeWASocket مش موجود في المكتبة');
      this.lib = {
        makeWASocket,
        useMultiFileAuthState: mod.useMultiFileAuthState,
        DisconnectReason: mod.DisconnectReason,
        fetchLatestBaileysVersion: mod.fetchLatestBaileysVersion,
        Browsers: mod.Browsers,
      };
      console.log('[wa] تم تحميل haydraxbaileys');
    } catch (err) {
      this.libError = err.message;
      console.warn('[wa] haydraxbaileys غير متاحة — التشغيل في الوضع التجريبي:', err.message);
    }
  }

  sessionDir(id) {
    return path.join(this.dir, id);
  }

  /**
   * مجلد الجلسة فيه مفاتيح اعتماد واتساب، فبيتعمل بصلاحية 0700 وبنضبطها
   * لو المجلد كان موجود من قبل. (الملفات جواه بتاخد 0600 من umask السيرفر.)
   */
  ensureSessionDir(id) {
    const dir = this.sessionDir(id);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    try {
      fs.chmodSync(dir, 0o700);
      // الملفات اللي اتكتبت قبل كده (من تشغيل قديم أو من البوت) بنقفلها كمان
      for (const name of fs.readdirSync(dir)) {
        try {
          fs.chmodSync(path.join(dir, name), 0o600);
        } catch {
          /* ملف مش قادر أعدله: نكمل */
        }
      }
    } catch {
      /* مش قادر أضبط الصلاحية: مش هنوقف الاقتران عشان كده */
    }
    return dir;
  }

  /**
   * هوية الجهاز اللي الجلسة بتقدّمها لواتساب. القيمة محفوظة جوه مجلد الجلسة،
   * فإعادة الاتصال بعد 515 والموقع والبوت كلهم بيقدّموا نفس الجهاز بالظبط.
   * (مش بنستخدم Browsers.appropriate: بتقرا نظام السيرفر فبتختلف من جهاز لجهاز.)
   */
  browserTuple(dir, phase = 'pair') {
    return resolveBrowser({
      dir,
      phase,
      Browsers: this.lib && this.lib.Browsers,
      onWarn: (msg) => console.warn('[wa]', msg),
    });
  }

  /**
   * إصدار واتساب ويب اللي بنسجّل بيه. بيتجاب من واتساب وبيتخزن شوية،
   * ولو الشبكة رفضت بنكمل بآخر إصدار معروف بدل إصدار المكتبة القديم.
   */
  async latestVersion() {
    if (this.version && Date.now() - this.versionAt < VERSION_TTL_MS) return this.version;
    try {
      const res = await Promise.race([
        this.lib.fetchLatestBaileysVersion(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('مهلة جلب الإصدار خلصت')), VERSION_FETCH_TIMEOUT_MS)
        ),
      ]);
      if (!res || !Array.isArray(res.version) || res.version.length !== 3) {
        throw new Error('رد غير متوقع من fetchLatestBaileysVersion');
      }
      this.version = res.version;
      this.versionAt = Date.now();
      console.log('[wa] إصدار واتساب ويب:', this.version.join('.'));
      return this.version;
    } catch (err) {
      if (this.version) return this.version;
      this.version = FALLBACK_VERSION;
      this.versionAt = 0; // نحاول نجيب الإصدار تاني في المرة الجاية
      console.warn('[wa] مش قادر أجيب آخر إصدار واتساب — هستخدم', FALLBACK_VERSION.join('.'), ':', err.message);
      return this.version;
    }
  }

  /** يطلب كود اقتران لرقم معيّن. */
  async requestPairing({ session, phone }) {
    const digits = normalizePhone(phone);
    if (!isValidPhone(digits)) {
      throw new Error('رقم غير صالح — اكتبه بالصيغة الدولية بدون + أو مسافات (مثال: 201012345678)');
    }
    await this.load();

    // وضع تجريبي صريح = أكواد وهمية بمزاج صاحب السيرفر.
    // لكن لو المكتبة ناقصة في وضع حقيقي، منطلبش كود وهمي: بنقول له بصراحة.
    if (!this.forceMock && !this.lib) {
      throw new Error(
        'مكتبة واتساب (haydraxbaileys) مش متاحة على السيرفر — راجع npm install، أو شغّل WHATSAPP_MOCK=1 لو عايز تجرّب الواجهة بأكواد وهمية'
      );
    }
    if (this.mock) return this.mockPairing({ session, digits });
    return this.realPairing({ session, digits });
  }
  mockPairing({ session, digits }) {
    const code = randomCode();
    const expiresAt = Date.now() + CODE_TTL_MS;
    this.emit('code', { sessionId: session.id, code, expiresAt, mock: true });

    if (this.autoLinkSeconds > 0) {
      const timer = setTimeout(() => {
        this.emit('linked', { sessionId: session.id });
      }, this.autoLinkSeconds * 1000);
      timer.unref?.();
    }
    return { code, expiresAt, mock: true };
  }

  async realPairing({ session, digits, forceGenerated = false }) {
    const dir = this.ensureSessionDir(session.id);

    const { makeWASocket, useMultiFileAuthState, DisconnectReason } = this.lib;
    const { state, saveCreds } = await useMultiFileAuthState(dir);
    const version = await this.latestVersion();
    // كود الاقتران: ثابت لو PAIR_CODE سليم، وإلا null = واتساب يولّد كود.
    // forceGenerated: بعد ما واتساب يرفض الكود الثابت بنعيد بكود عشوائي.
    const fixedCode = forceGenerated ? null : customPairCode();
    // الهوية بتتحسب مرة واحدة للاقتران كله: الكود وسوكيت إعادة التشغيل بعد 515
    // لازم يقدّموا نفس الجهاز، وإلا واتساب يشوفهم جهازين.
    const browser = this.browserTuple(dir);

    // نفس خيارات scripts/pair-check.js بالحرف — أي فرق هنا بيرجّع فشل الاقتران
    const socketOptions = () => ({
      auth: state,
      version,
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      browser,
    });

    const sock = makeWASocket(socketOptions());

    this.sockets.set(session.id, sock);
    // بنحتفظ بحالة الاعتماد على السوكيت نفسه عشان stop() تعرف إذا كان الجهاز
    // اتـربط فعلًا ولا لسه في مرحلة الكود.
    sock.__haydraState = state;
    sock.ev.on('creds.update', saveCreds);

    const pairing = await new Promise((resolve, reject) => {
      let settled = false;
      let handedOff = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      };
      const timer = setTimeout(() => fail(new Error('انتهت مهلة انتظار كود الاقتران من واتساب')), 30000);

      // بعد ما الموبايل يقبل الكود، واتساب بيقفل الاتصال بـ 515 (إعادة تشغيل
      // مطلوبة) وده طبيعي مش فشل. بنعيد الاتصال بنفس الاعتماد الجديد، والربط
      // بيتعلن لما الاتصال الجديد يفتح.
      const restartWithSavedCreds = () => {
        const creds = state && state.creds;
        if (!creds || !creds.registered) return false;
        if (sock.__haydraExpiry) {
          clearTimeout(sock.__haydraExpiry);
          sock.__haydraExpiry = null;
        }
        console.log('[wa] واتساب طلب إعادة تشغيل بعد الربط — بنعيد الاتصال بالاعتماد الجديد:', session.id);
        const next = makeWASocket(socketOptions());
        next.__haydraState = state;
        this.sockets.set(session.id, next);
        next.ev.on('creds.update', saveCreds);
        next.ev.on('connection.update', (u) => {
          if (u.connection === 'open') {
            handedOff = true;
            next.__haydraLinked = true;
            this.emit('linked', { sessionId: session.id });
            setTimeout(() => {
              try {
                next.end(undefined);
              } catch {
                /* الاتصال مقفول أصلًا */
              }
              this.sockets.delete(session.id);
            }, 1500);
          }
          if (u.connection === 'close') {
            if (handedOff) return;
            const code2 =
              u.lastDisconnect && u.lastDisconnect.error && u.lastDisconnect.error.output
                ? u.lastDisconnect.error.output.statusCode
                : null;
            this.sockets.delete(session.id);
            this.emit('closed', {
              sessionId: session.id,
              loggedOut: code2 === (DisconnectReason && DisconnectReason.loggedOut),
              reason:
                (u.lastDisconnect && u.lastDisconnect.error && u.lastDisconnect.error.message) ||
                'انقطع الاتصال بعد الربط',
            });
          }
        });
        return true;
      };

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr && !settled) {
          try {
            if (fixedCode) console.log('[wa] كود اقتران ثابت:', fixedCode);
            // المكتبة بتقبل كود مخصص كتاني باراميتر وترجّعه زي ما هو
            const pairing = await sock.requestPairingCode(digits, fixedCode || undefined);
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            // بنحفظ الكود على السوكيت عشان أي طلب تاني لنفس الرقم ما يقتلوش
            sock.__haydraCode = pairing;
            sock.__haydraExpires = Date.now() + CODE_TTL_MS;
            resolve({ code: pairing, expiresAt: sock.__haydraExpires, mock: false });
          } catch (err) {
            fail(err);
          }
        }

        if (connection === 'open') {
          // اتربط: مؤقّت انتهاء الكود ملوش لازمة
          sock.__haydraLinked = true;
          if (sock.__haydraExpiry) {
            clearTimeout(sock.__haydraExpiry);
            sock.__haydraExpiry = null;
          }
          this.emit('linked', { sessionId: session.id });
          // بعد الربط بنسلّم الجلسة لعملية البوت: نقفل اتصالنا عشان مفيش
          // اتصالين شغالين على نفس ملفات الاعتماد.
          handedOff = true;
          setTimeout(() => {
            try {
              sock.end(undefined);
            } catch {
              /* الاتصال مقفول أصلًا */
            }
            this.sockets.delete(session.id);
          }, 1500);
        }

        if (connection === 'close') {
          if (handedOff) return;
          const statusCode = lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
            ? lastDisconnect.error.output.statusCode
            : null;
          const loggedOut = statusCode === (DisconnectReason && DisconnectReason.loggedOut);
          // 515/428/408 بعد الربط = إعادة تشغيل مطلوبة، مش فشل
          const restartCode = statusCode === 515 || statusCode === 428 || statusCode === 408;
          if (restartCode && restartWithSavedCreds()) return;
          this.sockets.delete(session.id);
          // 400 = واتساب رفض طلب الربط. لو كنا بنبعت كود ثابت، بنعيد الاقتران
          // فورًا بكود عشوائي بدل ما نسيب المستخدم في طريق مسدود، وبنبلّغ
          // الصفحة بالكود الجديد من خلال حدث recode.
          if (statusCode === 400 && fixedCode && settled && !sock.__haydraFallback) {
            sock.__haydraFallback = true;
            console.warn('[wa] واتساب رفض الكود الثابت — بنعيد الاقتران بكود عشوائي');
            this.realPairing({ session, digits, forceGenerated: true })
              .then((res) => {
                this.emit('recode', {
                  sessionId: session.id,
                  code: res.code,
                  expiresAt: res.expiresAt,
                  reason: 'واتساب رفض الكود الثابت',
                });
              })
              .catch((err) => {
                console.error('[wa] الاقتران بكود عشوائي فشل كمان:', err.message);
                this.emit('closed', {
                  sessionId: session.id,
                  loggedOut: false,
                  reason: 'واتساب رفض الكود — جرّب كود جديد',
                });
              });
            return;
          }
          this.emit('closed', {
            sessionId: session.id,
            loggedOut,
            reason:
              statusCode === 400
                ? 'واتساب رفض طلب الربط — جرّب كود جديد'
                : (lastDisconnect && lastDisconnect.error && lastDisconnect.error.message) || 'انقطع الاتصال',
          });
          if (!settled) fail(new Error('انقطع الاتصال قبل استلام الكود'));
        }
      });
    }).catch((err) => {
      // مفيش كود: مفيش سبب نسيب الاتصال مفتوح بكود ميت
      this.sockets.delete(session.id);
      try {
        sock.end(undefined);
      } catch {
        /* مقفول أصلًا */
      }
      throw err;
    });

    console.log('[wa] كود اقتران للرقم', digits, '— الجهاز لسه مش مربوط، الكود صالح لحد ما السوكيت يقفل');

    // مؤقّت مستقل: الكود بيموت بعد دقيقتين، والسوكيت ميفضلش مفتوح على كود ميت.
    // لو الجلسة اتربطت، حدث 'open' بيلغي المؤقّت ده قبل ما ينفّذ.
    const expiry = setTimeout(() => {
      if (this.sockets.get(session.id) !== sock) return;
      if (state && state.creds && state.creds.registered) return;
      this.sockets.delete(session.id);
      try {
        sock.end(undefined);
      } catch {
        /* مقفول أصلًا */
      }
      console.log('[wa] انتهت صلاحية كود الاقتران:', session.id);
      this.emit('closed', {
        sessionId: session.id,
        loggedOut: false,
        reason: 'انتهت صلاحية كود الاقتران — اطلب كود جديد',
      });
    }, CODE_TTL_MS);
    expiry.unref?.();
    sock.__haydraExpiry = expiry;

    return pairing;
  }

  async stop(sessionId, { logout = true } = {}) {
    const sock = this.sockets.get(sessionId);
    if (!sock) return;
    try {
      if (sock.__haydraExpiry) {
        clearTimeout(sock.__haydraExpiry);
        sock.__haydraExpiry = null;
      }
      const creds = sock.__haydraState && sock.__haydraState.creds;
      const registered = !!(creds && creds.registered);
      // logout() بيبعت remove-companion-device لواتساب. ما ينفعش أبدًا على اقتران
      // لسه ما كملش: واتساب بيلغي الطلب اللي الموبايل بيكمله ويرد «حصل خطأ».
      // __haydraLinked بيتحط لما الاتصال يفتح فعلًا بعد الربط، وده الشرط الوحيد
      // اللي يسمح بالـ logout.
      const canLogout = logout && registered && !!sock.__haydraLinked;
      if (canLogout) await sock.logout().catch(() => {});
      else sock.end?.(undefined);
      if (logout && registered && !sock.__haydraLinked) {
        console.warn('[wa] اقتران لسه ما كملش — قفلنا الاتصال من غير logout عشان ما نلغيش الطلب');
      }
    } finally {
      this.sockets.delete(sessionId);
    }
  }

  /** يمسح ملفات الجلسة من الديسك بعد الفصل. */
  removeFiles(sessionId) {
    const dir = this.sessionDir(sessionId);
    fs.rmSync(dir, { recursive: true, force: true });
    // ميديا «مشاهدة مرة واحدة» المحفوظة للرقم ده بتتشال معاه، وإلا تفضل يتيمة
    // على الديسك بعد ما الحساب/الرقم يتمسح.
    fs.rmSync(path.join(VIEWONCE_DIR, String(sessionId)), { recursive: true, force: true });
  }
}

module.exports = { WhatsAppManager, normalizePhone, isValidPhone, CODE_TTL_MS, customPairCode };
