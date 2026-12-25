# حَيدرة — منصة أكواد الاقتران

موقع يربط رقم واتساب بالبوت بكود اقتران من المتصفح، بدون QR وبدون برامج وسيطة، مع حسابات وجلسات معزولة لكل رقم، ولوحة تحكم، وبوت أوامر يعمل على نفس قاعدة البيانات.

**الموقع:** <https://haydraxbot.duckdns.org>

![الصفحة الرئيسية](docs/screenshots/readme-home.png)

![صفحة أوامر البوت](docs/screenshots/readme-commands.png)

---

# العربية

## نظرة عامة

جزءان في مستودع واحد:

- **الموقع** — Node.js + Express، واجهات HTML/CSS/JavaScript بدون framework، تخزين SQLite عبر `better-sqlite3`.
- **البوت** — عملية منفصلة (`npm run bot`) تقرأ الأرقام من نفس قاعدة البيانات، ومبنية على `haydraxbaileys`.

لا خدمات خارجية إلزامية: البريد عبر SMTP اختياري، والجلسات وملفات الوسائط على قرص السيرفر.

> `haydraxbaileys` مكتبة غير رسمية لواتساب. تشغيل رقم عبرها مخالف لشروط استخدام واتساب في حالات كثيرة، وقد يؤدي إلى حظر الرقم.

## المميزات

**الموقع**
- ربط رقم بكود اقتران: يُولَّد الكود، يُدخل على الموبايل من «الأجهزة المرتبطة»، وتُفتح الجلسة.
- جلسة معزولة لكل رقم، وملفاتها في `SESSIONS_DIR`.
- حسابات: تسجيل، تفعيل بريد، دخول، استعادة كلمة سر، خروج من كل الأجهزة.
- لوحة تحكم: حالة الجلسات، إعادة الربط، فصل الجلسة، حذفها.
- لوحة إدارة: المستخدمون، الخطط، ترقية حساب لأدمن، إدارة الجلسات. أي حساب غير إداري على `/admin` يحصل على 404.
- صفحات عامة: الرئيسية، الخطط، الأوامر، الشروط، الخصوصية، التواصل.
- SEO: `sitemap.xml`، `robots.txt`، وسوم canonical، وملف تحقق Google Search Console يُقرأ من مجلد دون تعديل كود.
- حدود محاولات لكل IP ولكل حساب، وجلسات موقّعة بكوكي `httpOnly`.

**البوت**
- 87 أمرًا في `bot/commands/`، تُبنى قائمتها في صفحة الأوامر من نفس الملفات.
- أوامر المجموعات: منع الروابط، منع التاجات، منع المكالمات، منع الحذف، قفل وفتح، ترقية/تنزيل مشرفين.
- وسائط: ملصقات، صور، فيديو، تحويل وتصغير، معالجة بـ`sharp` و`node-webpmux` و`ffmpeg`.
- أدوات: AFK، نسخ احتياطي، قائمة الأوامر، ألعاب، ترجمة، بحث.
- البادئة والمالك من متغيرات البيئة (`BOT_PREFIX`, `BOT_OWNER`).

## التشغيل

يتطلب Node.js 18+.

```bash
git clone https://github.com/0xBx2/Bots-Website.git
cd Bots-Website
npm install
cp .env.example .env
```

قبل التشغيل: اضبط `SESSION_SECRET` بقيمة عشوائية طويلة (32 حرفًا أو أكثر). إن تُرك فارغًا يُولَّد سر عشوائي ويُحفظ في ملف بصلاحية 0600 خارج المستودع.

```bash
npm start        # الموقع على http://localhost:3000
npm run bot      # البوت، عملية منفصلة
```

للتشغيل الدائم: `pm2` أو `systemd` للعمليتين، مع Nginx أو Caddy أمام الموقع وشهادة SSL.

### أوامر مساعدة

```bash
npm run dev              # node --watch server.js
npm run seed             # حساب عرض + بيانات
npm run build:commands   # بناء قائمة الأوامر
node scripts/make-admin.js you@example.com
```

## متغيرات البيئة

| المتغير | الوظيفة |
| --- | --- |
| `PORT` | بورت الموقع (افتراضي 3000) |
| `BASE_URL` | رابط الموقع الكامل (روابط التفعيل، canonical، sitemap) |
| `NODE_ENV` | `production` يجعل الكوكي `secure` — يتطلب HTTPS |
| `TRUST_PROXY` | `1` خلف بروكسي فقط، لقراءة IP الحقيقي |
| `SESSION_SECRET` | مفتاح توقيع كوكي الجلسة |
| `SESSION_SECRET_FILE` | مسار ملف السر عند عدم ضبط `SESSION_SECRET` |
| `SEO_VERIFY_DIR` | مجلد ملف تحقق Google (افتراضي `./data/google-verify`) |
| `DB_FILE` | مسار قاعدة البيانات (افتراضي `./data/haydra.db`) |
| `SESSIONS_DIR` | مجلد ملفات جلسات واتساب |
| `WHATSAPP_MOCK` | `1` = أكواد اقتران وهمية بدون اتصال حقيقي |
| `MOCK_AUTOLINK_SECONDS` | في الوضع التجريبي: مدة الانتقال إلى «متصل» |
| `PAIR_CODE` | كود اقتران ثابت (8 حروف) بدل العشوائي |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | البريد (اختياري؛ بدونه يُطبع رابط التفعيل في الطرفية) |
| `MAIL_FROM` | اسم وعنوان المرسل |
| `BOT_PREFIX`, `BOT_OWNER` | بادئة الأوامر ورقم المالك |
| `CHANNEL_FORWARD`, `CHANNEL_JID` | إعادة توجيه ردود البوت من قناة، وتحديد قناة واحدة |
| `PAY_WHATSAPP`, `PAY_PRICE` | زرار الدفع وسعر الخطة (يختفي البلوك إن كانا فارغين) |
| `SUPPORT_WHATSAPP` | رقم الدعم |
| `DEMO_LOGIN` | `1` = دخول تجريبي للعرض في التطوير فقط |
| `LOGIN_IP_LIMIT`, `SIGNUP_IP_LIMIT`, `LOGIN_ACCOUNT_LIMIT`, `SIGNUP_ACCOUNT_LIMIT` | حدود المحاولات (اختيارية) |

## المسارات

| المسار | المحتوى |
| --- | --- |
| `/` | الرئيسية |
| `/plans` | الخطط |
| `/commands` | أوامر البوت |
| `/terms`, `/privacy`, `/contact` | صفحات قانونية وتواصل |
| `/signup`, `/login`, `/forgot`, `/reset`, `/verify` | الحساب والتفعيل |
| `/pair` | ربط رقم بكود اقتران |
| `/dashboard` | لوحة صاحب الرقم |
| `/admin` | لوحة الإدارة (أدمن فقط) |

واجهة JSON تحت `/api`: المصادقة `/api/auth/...`، الجلسات `/api/sessions/...`، الإدارة `/api/admin/...`.

## بنية المشروع

```
server.js           نقطة تشغيل الموقع
routes/             صفحات، API، SEO
views/              قوالب HTML
public/             ملفات ثابتة
lib/                منطق الخادم: قاعدة البيانات، المصادقة، البريد، الخطط
bot/                البوت: index.js، commands/، lib/
data/               قاعدة البيانات (خارج Git)
sessions/           ملفات جلسات واتساب (خارج Git)
scripts/            seed، make-admin، build-commands
```

## الترخيص

MIT — انظر [`LICENSE`](LICENSE). Copyright (c) 2026 0xBx2.

---

# English

## Overview

Two halves in one repository:

- **Site** — Node.js + Express, HTML/CSS/JavaScript views with no framework, SQLite via `better-sqlite3`.
- **Bot** — a separate process (`npm run bot`) reading numbers from the same database, built on `haydraxbaileys`.

No mandatory external services: SMTP is optional, sessions and media files stay on the server disk.

> `haydraxbaileys` is an unofficial WhatsApp library. Automating a WhatsApp account violates WhatsApp's Terms of Service in many cases and can get a number banned.

## Features

**Site**
- Pairing-code linking: a code is generated, entered on the phone under *Linked devices*, and the session opens.
- One isolated session per number, stored under `SESSIONS_DIR`.
- Accounts: signup, email verification, login, password reset, logout from all devices.
- Dashboard: session state, re-pair, disconnect, delete.
- Admin panel: users, plans, promote to admin, session management. Non-admin accounts get a 404 on `/admin`.
- Public pages: home, plans, commands, terms, privacy, contact.
- SEO: `sitemap.xml`, `robots.txt`, canonical tags, and a Google Search Console verification file read from a directory without code changes.
- Rate limits per IP and per account; sessions signed into an `httpOnly` cookie.

**Bot**
- 87 commands in `bot/commands/`; the commands page is generated from the same files.
- Group tools: anti-link, anti-tag, anti-call, anti-delete, open/close, promote/demote.
- Media: stickers, images, video, conversion and resizing via `sharp`, `node-webpmux` and `ffmpeg`.
- Utilities: AFK, backup, command list, games, translation, search.
- Prefix and owner come from environment variables (`BOT_PREFIX`, `BOT_OWNER`).

## Run

Requires Node.js 18+.

```bash
git clone https://github.com/0xBx2/Bots-Website.git
cd Bots-Website
npm install
cp .env.example .env
```

Set `SESSION_SECRET` to a long random value (32+ characters) before starting. Left empty, a random secret is generated and stored in a `0600` file outside the repository.

```bash
npm start        # site on http://localhost:3000
npm run bot      # bot, separate process
```

For permanent hosting run both under `pm2` or `systemd`, behind Nginx or Caddy with SSL.

### Helper commands

```bash
npm run dev              # node --watch server.js
npm run seed             # demo account and data
npm run build:commands   # rebuild the command list
node scripts/make-admin.js you@example.com
```

## Environment

| Variable | Purpose |
| --- | --- |
| `PORT` | Site port (default 3000) |
| `BASE_URL` | Full site URL (verification links, canonical, sitemap) |
| `NODE_ENV` | `production` makes the cookie `secure` — requires HTTPS |
| `TRUST_PROXY` | `1` behind a proxy only, to read the real client IP |
| `SESSION_SECRET` | Session cookie signing key |
| `SESSION_SECRET_FILE` | Secret file path when `SESSION_SECRET` is unset |
| `SEO_VERIFY_DIR` | Google verification directory (default `./data/google-verify`) |
| `DB_FILE` | Database path (default `./data/haydra.db`) |
| `SESSIONS_DIR` | WhatsApp session files directory |
| `WHATSAPP_MOCK` | `1` = mock pairing codes, no real connection |
| `MOCK_AUTOLINK_SECONDS` | Mock mode: delay before a session turns connected |
| `PAIR_CODE` | Fixed 8-character pairing code instead of a random one |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Email (optional; without it the verification link prints to the terminal) |
| `MAIL_FROM` | Sender name and address |
| `BOT_PREFIX`, `BOT_OWNER` | Command prefix and owner number |
| `CHANNEL_FORWARD`, `CHANNEL_JID` | Forward bot replies from a channel; force a single channel |
| `PAY_WHATSAPP`, `PAY_PRICE` | Payment button and plan price (block hidden when both empty) |
| `SUPPORT_WHATSAPP` | Support number |
| `DEMO_LOGIN` | `1` = demo login for showcases, development only |
| `LOGIN_IP_LIMIT`, `SIGNUP_IP_LIMIT`, `LOGIN_ACCOUNT_LIMIT`, `SIGNUP_ACCOUNT_LIMIT` | Rate limits (optional) |

## Routes

| Route | Content |
| --- | --- |
| `/` | Home |
| `/plans` | Plans |
| `/commands` | Bot commands |
| `/terms`, `/privacy`, `/contact` | Legal and contact pages |
| `/signup`, `/login`, `/forgot`, `/reset`, `/verify` | Account and verification |
| `/pair` | Pair a number with a code |
| `/dashboard` | Number owner dashboard |
| `/admin` | Admin panel (admin only) |

JSON API under `/api`: auth at `/api/auth/...`, sessions at `/api/sessions/...`, admin at `/api/admin/...`.

## Layout

```
server.js           site entry point
routes/             pages, API, SEO
views/              HTML templates
public/             static assets
lib/                server logic: database, auth, email, plans
bot/                bot: index.js, commands/, lib/
data/               database (outside Git)
sessions/           WhatsApp session files (outside Git)
scripts/            seed, make-admin, build-commands
```

## License

MIT — see [`LICENSE`](LICENSE). Copyright (c) 2026 0xBx2.
