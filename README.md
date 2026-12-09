# حَيدرة — منصة أكواد الاقتران

موقع يربط رقم واتساب بالبوت بكود اقتران من المتصفح، بدون QR وبدون برامج وسيطة،
مع حسابات وبريد تفعيل ولوحة تحكم للجلسات، وبوت أوامر مستقل بيشتغل على نفس قاعدة البيانات.

- الواجهة: HTML + CSS + JavaScript عادي في المتصفح (مفيش أي framework).
- السيرفر: Node.js + Express.
- التخزين: SQLite محلي (`better-sqlite3`).
- واتساب: مكتبة `haydraxbaileys` (فورك Baileys بتاعك).
- مفيش أي API خارجي: البريد عبر SMTP بتاعك، وكل حاجة تانية على السيرفر.

## نظرة سريعة

| الرئيسية | الخطط |
|---|---|
| ![الرئيسية](docs/screenshots/home.png) | ![الخطط](docs/screenshots/plans.png) |

| ربط رقم — خطوة الرقم | ربط رقم — الكود |
|---|---|
| ![خطوة الرقم](docs/screenshots/pair-form.png) | ![الكود](docs/screenshots/pair.png) |

| ربط رقم — تم الاقتران | لوحة التحكم |
|---|---|
| ![تم](docs/screenshots/pair-done.png) | ![لوحة التحكم](docs/screenshots/dashboard.png) |

| أوامر البوت | لوحة الإدارة |
|---|---|
| ![الأوامر](docs/screenshots/commands.png) | ![الإدارة](docs/screenshots/admin.png) |

| موبايل — الرئيسية | موبايل — ربط رقم |
|---|---|
| ![موبايل الرئيسية](docs/screenshots/mobile-home.png) | ![موبايل ربط رقم](docs/screenshots/mobile-pair.png) |

> الصور مأخوذة في الوضع التجريبي (`WHATSAPP_MOCK=1`)، فالكود الظاهر وهمي.

---

## 1) المتطلبات

- Node.js نسخة 18 أو أحدث (مجرّب على 22).
- npm.
- (اختياري) حساب SMTP لو عايز رسائل التفعيل تتبعت فعليًا.
- (اختياري) رقم واتساب للاختبار.

---

## 2) التشغيل المحلي

```bash
git clone https://github.com/0xBx2/Bots-Website.git
cd Bots-Website
npm install
```

انسخ ملف الإعدادات وعدّل القيم:

```bash
cp .env.example .env
```

أقل حاجة لازم تغيّرها في `.env`:

```
SESSION_SECRET=قيمة-عشوائية-طويلة-32-حرف-على-الأقل
```

بعد كده شغّل:

```bash
npm start
```

وافتح `http://localhost:3000`.

### وضع التطوير بدون واتساب حقيقي

لو مش عايز توصل برقم حقيقي وانت بتشتغل على التصميم:

```
WHATSAPP_MOCK=1
```

كده أي طلب كود اقتران بيرجع كود وهمي، وبيظهر شريط أصفر فوق الصفحة بيقول إن الوضع تجريبي.

### البريد في التطوير

لو `SMTP_HOST` فاضي، رسالة التفعيل مش بتتبعت: رابط التفعيل بيتطبع في التيرمنال
وبيرجع كمان في رد التسجيل (وضع تطوير بس). في الإنتاج لازم تضبط SMTP.

---

## 3) ربط واتساب الحقيقي

المكتبة موجودة في `optionalDependencies` عشان `npm install` ميفشلش لو حصلت مشكلة في تثبيتها.
ثبّتها صريح:

```bash
npm install haydraxbaileys
```

وتأكد إن في `.env`:

```
WHATSAPP_MOCK=0
```

كل رقم بياخد مجلد جلسة خاص بيه في `sessions/<id>`، وملفات الاعتماد بتتحفظ هناك.

---

## 4) تشغيل البوت (الأوامر)

الموقع بيعمل الجلسة ويسلّم الكود. الأوامر نفسها بتشتغل في عملية تانية:

```bash
npm run bot
```

البوت بيقرأ الأرقام المتصلة من `data/haydra.db`، وبيحمّل الأوامر من `bot/commands/`.
كل أمر في ملف لوحده:

```js
module.exports = {
  name: 'ping',
  aliases: ['بينج'],
  description: 'يتأكد إن البوت شغال',
  async run({ reply }) {
    reply('pong');
  },
};
```

لو عايز أمر يشتغل لأصحاب خطة أعلى بس، حطّ `plan: 'paid'` أو `plan: 'unlimited'`
جوه الملف. البوت بيقرا خطة صاحب الرقم **وقت كل أمر**، فالتغيير من `/admin` بيسري
على الأمر اللي بعده على طول من غير restart ولا إعادة اتصال. الحساب اللي خطته أقل
بياخد رسالة ترقية بدل ما الأمر يتنفّذ، ولو الخطة مش مقروءة الأمر بيتقفل (مش بيتفتح).

الأوامر الحالية: `menu` / `ping` / `owner` / `info`.

> لتشغيل دائم على السيرفر: شغّل الاتنين تحت مدير عمليات (`pm2` أو `systemd`)، مثال:

```bash
pm2 start server.js --name haydra-web
pm2 start bot/index.js --name haydra-bot
pm2 save
```

---

## 5) صفحة الأوامر `/commands`

الصفحة دي بتعرض كل أوامر البوت بالتفصيل، ومش مكتوبة بإيد: بتتقرا من ملفات
`bot/commands/*.js` نفسها عبر `lib/commands-meta.js`. أي أمر جديد بملف جديد
بيظهر في الصفحة وفي `.menu` من غير أي تعديل تاني.

كل أمر بيوصّف نفسه بالحقول دي:

| الحقل | إلزامي | وظيفته |
|---|---|---|
| `name` | ✔ | اسم الأمر من غير البادئة |
| `run` | ✔ | الدالة اللي بتنفّذ الأمر |
| `description` | — | سطر واحد بيظهر في `.menu` وفي الصفحة |
| `aliases` | — | أسماء بديلة (عربي وإنجليزي) |
| `category` | — | تصنيف الصفحة: أساسي / معلومات / المطوّر |
| `plan` | — | أقل خطة تشغّل الأمر: `free` (الافتراضي) أو `paid` أو `unlimited` |
| `detail` | — | شرح أطول بيظهر في صفحة الأوامر |
| `usage` | — | شكل الاستخدام، مثل `.ping` |
| `examples` | — | أمثلة جاهزة للنسخ |

---

## 6) لوحة الإدارة `/admin`

صفحة للمالك بس، وفيها حاجتين:

**جدول الحسابات** — كل حساب ببريده وخطته وعدد أرقامه وهل بريده مفعّل ولا لأ وتاريخ
تسجيله. من نفس الصف بتغيّر الخطة (مجانية / مدفوعة / غير محدودة) بضغطة، وبتدي
أو بتشيل صفة الأدمن.

**جدول الأرقام** — كل رقم على المنصة مع صاحب الرقم وحالته (مربوط / مستني الكود /
مفصول) وتاريخ ربطه. ومن هنا بتفصل الرقم أو تحذفه نهائيًا.

- الحماية على السيرفر: `/admin` وكل `POST /api/admin/...` بيرجعوا **404** لأي حساب
  مش أدمن، فالصفحة مش موجودة أصلًا بالنسبة له.
- صفة الأدمن عمود `is_admin` في جدول `users`، مش باراميتر في اللينك. الأدمن ما
  يقدرش يشيل صفة الأدمن من حسابه هو (عشان ما يقفلش على نفسه).
- أول حساب أدمن على السيرفر:

```bash
node scripts/make-admin.js you@example.com        # يفعّل
node scripts/make-admin.js you@example.com --off  # يشيل
```

- «فصل» بيوقف الاتصال ويسيب ملفات الجلسة، و«حذف» بيمسح الملفات والصف نهائيًا.
  الاتنين وأي تغيير خطة أو صفة أدمن بيتسجلوا في `audit_log` باسم الأدمن اللي عملهم.
- الخطط معرّفة في `lib/plans.js`: المجانية رقم واحد، المدفوعة ٣ أرقام، وغير المحدودة
  بلا حد. المدفوعة وغير المحدودة مش معروضين للشرا — التفعيل من `/admin` بس.

---

## 7) حالة الأرقام المباشرة

كل رقم في لوحة التحكم بيوريك **متصل الآن** أو **غير متصل** مع وقت آخر نبضة.

- البوت بيكتب `sessions/<id>/status.json` وهو بيتصل، وبينبض كل ٣٠ ثانية.
- الموقع بيقرا نفس الملف، واللوحة بتسأل `/api/sessions/status` كل ١٥ ثانية.
- النبضة أقدم من ٩٠ ثانية = "غير متصل"، عشان لو البوت وقع الحالة متفضلش غلط.
- في الوضع التجريبي (`WHATSAPP_MOCK=1`) الموقع نفسه هو اللي بيكتب الحالة، فالصفحة شغالة من غير بوت.

---

## 8) ربط أي بوت بالمنصة

المنصة مش بتشغّل الأوامر بنفسها. هي بتعمل الجلسة (كود الاقتران)، بتحفظ ملفات الاعتماد في
`sessions/<id>`، وبتحفظ حالة الرقم في `data/haydra.db`. أي بوت بتكتبه يقدر يشتغل على نفس
الأرقام لو فتح نفس الجلسات.

**الخطوات:**

1. نفس الإعدادات: نفس `DB_FILE` ونفس `SESSIONS_DIR`، أو شغّل البوت من نفس مجلد المشروع.
2. `npm install haydraxbaileys`.
3. اقرأ الأرقام المتصلة من `lib/session-store.js`:

```js
const { listLinked, sessionDir } = require('./lib/session-store');

for (const session of listLinked()) {
  const { state, saveCreds } = await useMultiFileAuthState(sessionDir(session.id));
  const sock = makeWASocket({ auth: state, printQRInTerminal: false });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('messages.upsert', handler); // الأوامر بتاعتك هنا
}
```

مثال كامل جاهز للتشغيل: `examples/my-bot.js` (`node examples/my-bot.js`).

**قواعد لازم تلتزم بيها:**

- جلسة واحدة = اتصال واحد. متشغّلش نفس الجلسة في عمليتين في نفس الوقت.
- لما الربط ينجح، الموقع بيقفل اتصاله ويسيب الجلسة للبوت (handoff)، فمفيش تعارض.
- البوت بيزامن نفسه كل 20 ثانية: رقم جديد يتصل يبدأ لوحده، ورقم يتشال يقف.
- لو بوتك في مجلد تاني، ظبط `DB_FILE` و `SESSIONS_DIR` في `.env` بتاعه على مسارات المنصة.

## 9) النشر على سيرفر

1. ارفع المشروع على السيرفر (git clone أو zip).
2. `npm install --omit=dev` ثم `npm install haydraxbaileys`.
3. اعمل `.env` بالقيم:

```
NODE_ENV=production
PORT=3000
BASE_URL=https://your-domain.com
SESSION_SECRET=<قيمة عشوائية طويلة>
DB_FILE=./data/haydra.db
SESSIONS_DIR=./sessions
WHATSAPP_MOCK=0
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your@gmail.com
SMTP_PASS=<app password>
MAIL_FROM=حَيدرة <your@gmail.com>
```

4. شغّل `npm start` (أو pm2 زي فوق).
5. حط Nginx أو Caddy قبله كـ reverse proxy مع شهادة SSL:

```nginx
server {
  server_name your-domain.com;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

6. خد نسخة احتياطية من `data/haydra.db` و `sessions/` — فيهم الحسابات وملفات الجلسات.

> الكوكي بيبقى `secure` تلقائيًا لما `NODE_ENV=production`، فالسايت لازم يشتغل على HTTPS.

---

## 10) الخطط

| | المجانية | المدفوعة | غير المحدودة |
|---|---|---|---|
| الأرقام | 1 | 3 | غير محدود |
| كود اقتران | ✔ | ✔ | ✔ |
| لوحة تحكم | ✔ | ✔ | ✔ |
| كل أوامر البوت | — | حسب الأمر | ✔ |

الحدود مطبقة في السيرفر (`lib/plans.js` + `routes/api.js`)، مش في الواجهة بس.

**الدفع الإلكتروني مش مفعّل.** الترقية دلوقتي من لوحة الإدارة (`/admin`) بضغطة،
ولو محتاج تعملها من غير المتصفح:

```bash
node -e "const db=require('better-sqlite3')('data/haydra.db'); db.prepare(\"UPDATE users SET plan='unlimited' WHERE email=?\").run('user@example.com');"
```

---

## 11) بنية المشروع

```
server.js            تشغيل السيرفر وربط الراوترز
lib/db.js            قاعدة البيانات (users / wa_sessions / audit_log)
lib/auth.js          تشفير كلمة السر + كوكي الجلسة (JWT)
lib/plans.js         تعريف الخطط وحدودها
lib/whatsapp.js      مدير جلسات واتساب + كود الاقتران (+ وضع تجريبي)
lib/session-store.js واجهة يقرا منها أي بوت أرقام المنصة
lib/session-status.js حالة الاتصال الحقيقية لكل رقم (نبضة من البوت)
lib/commands-meta.js  يقرا أوامر البوت عشان صفحة /commands
lib/mailer.js        إرسال البريد عبر SMTP
lib/ratelimit.js     حدود بسيطة للطلبات
routes/pages.js      صفحات الموقع
routes/api.js        واجهة JSON (تسجيل، تفعيل، ربط، فصل)
views/               قوالب الصفحات
public/              CSS و JavaScript المتصفح والخطوط والأيقونات
bot/                 بوت الأوامر (index.js + commands/)
examples/my-bot.js   مثال بوت خارجي بيشتغل على أرقام المنصة
scripts/seed.js      حساب عرض للتصميم
scripts/make-admin.js يخلي حساب أدمن
```

## 12) بيانات العرض

```bash
node scripts/seed.js
```

بينشئ `demo@haydra.local` بكلمة سر `demo12345` (حساب مفعّل، خطة غير محدودة، رقمين للعرض).
لو عايز تفتح صفحات `/pair` و `/dashboard` من غير تسجيل دخول وانت بتصمّم:

```
DEMO_LOGIN=1
```

(بيتجاهل تمامًا لما `NODE_ENV=production`.)

## 13) اللي لسه ناقص

- بوابة دفع للخطة غير المحدودة (الترقية يدوية دلوقتي).
- استعادة كلمة السر (الجدول فيه أعمدة `reset_token` جاهزة، الصفحة لسه مش متعملة).
- تحميل الأوامر المتقدمة (يوتيوب/تيك توك) — البوت فيه الهيكل بس.
- إشعارات عند فصل الجلسة من التليفون.

## 14) ملاحظات مهمة

- Baileys مكتبة غير رسمية؛ أي رقم بيتوصل بيها معرّض للحظر. استخدامك للخدمة على مسؤوليتك.
- المنصة غير مرتبطة رسميًا بـ WhatsApp LLC أو Meta.
- متحطش `data/` ولا `sessions/` ولا `.env` في git (موجودين في `.gitignore`).

---

© 2026 حَيدرة — جميع الحقوق محفوظة. البناء والتطوير: [0xBx2](https://github.com/0xBx2)
