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

| ربط رقم | لوحة التحكم |
|---|---|
| ![ربط رقم](docs/screenshots/pair.png) | ![لوحة التحكم](docs/screenshots/dashboard.png) |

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

الأوامر الحالية: `menu` / `ping` / `owner` / `info`.

> لتشغيل دائم على السيرفر: شغّل الاتنين تحت مدير عمليات (`pm2` أو `systemd`)، مثال:

```bash
pm2 start server.js --name haydra-web
pm2 start bot/index.js --name haydra-bot
pm2 save
```

---

## 5) النشر على سيرفر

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

## 6) الخطط

| | المجانية | غير المحدودة |
|---|---|---|
| الأرقام | 1 | غير محدود |
| كود اقتران | ✔ | ✔ |
| لوحة تحكم | ✔ | ✔ |
| كل أوامر البوت | — | ✔ |

الحدود مطبقة في السيرفر (`lib/plans.js` + `routes/api.js`)، مش في الواجهة بس.

**الدفع الإلكتروني مش مفعّل.** الترقية دلوقتي يدوية:

```bash
node -e "const db=require('better-sqlite3')('data/haydra.db'); db.prepare(\"UPDATE users SET plan='unlimited' WHERE email=?\").run('user@example.com');"
```

---

## 7) بنية المشروع

```
server.js            تشغيل السيرفر وربط الراوترز
lib/db.js            قاعدة البيانات (users / wa_sessions / audit_log)
lib/auth.js          تشفير كلمة السر + كوكي الجلسة (JWT)
lib/plans.js         تعريف الخطط وحدودها
lib/whatsapp.js      مدير جلسات واتساب + كود الاقتران (+ وضع تجريبي)
lib/mailer.js        إرسال البريد عبر SMTP
lib/ratelimit.js     حدود بسيطة للطلبات
routes/pages.js      صفحات الموقع
routes/api.js        واجهة JSON (تسجيل، تفعيل، ربط، فصل)
views/               قوالب الصفحات
public/              CSS و JavaScript المتصفح والخطوط والأيقونات
bot/                 بوت الأوامر (index.js + commands/)
scripts/seed.js      حساب عرض للتصميم
```

## 8) بيانات العرض

```bash
node scripts/seed.js
```

بينشئ `demo@haydra.local` بكلمة سر `demo12345` (حساب مفعّل، خطة غير محدودة، رقمين للعرض).
لو عايز تفتح صفحات `/pair` و `/dashboard` من غير تسجيل دخول وانت بتصمّم:

```
DEMO_LOGIN=1
```

(بيتجاهل تمامًا لما `NODE_ENV=production`.)

## 9) اللي لسه ناقص

- بوابة دفع للخطة غير المحدودة (الترقية يدوية دلوقتي).
- استعادة كلمة السر (الجدول فيه أعمدة `reset_token` جاهزة، الصفحة لسه مش متعملة).
- تحميل الأوامر المتقدمة (يوتيوب/تيك توك) — البوت فيه الهيكل بس.
- إشعارات عند فصل الجلسة من التليفون.

## 10) ملاحظات مهمة

- Baileys مكتبة غير رسمية؛ أي رقم بيتوصل بيها معرّض للحظر. استخدامك للخدمة على مسؤوليتك.
- المنصة غير مرتبطة رسميًا بـ WhatsApp LLC أو Meta.
- متحطش `data/` ولا `sessions/` ولا `.env` في git (موجودين في `.gitignore`).

---

© 2026 حَيدرة — جميع الحقوق محفوظة. البناء والتطوير: [0xBx2](https://github.com/0xBx2)
