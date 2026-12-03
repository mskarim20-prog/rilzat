# ريلزات

تطبيق ويب (PWA) عربي RTL: فيديوهات وأخبار مفيدة في 10 مجالات، يتشغلو داخل التطبيق.

## التشغيل
    cd /workspace/rilzat-app
    YOUTUBE_API_KEY=... node server.js     # المفتاح اختياري
    # http://localhost:8787

بلا أي npm install (Node 18+ برك).

## الملفات
- `data/accounts.json`: الحسابات (يتولد من `/workspace/reels-bot/accounts.md` بـ `npm run accounts`)
- `data/seed.json`: الفيديوهات والأخبار المختارة يدوياً مع «علاش يفيدك»
- `data/social.json`: منشورات TikTok/Instagram/Facebook مختارة (رابط عمومي)، تتشغل بالـembed الرسمي
- `config/blocklist.json`: قواعد المحتوى (ربا/رافعة، وعود ربح، سياسة، تجسس، كريبتو = تحذير)
- `data/feedback.json` + `FEEDBACK_LOG`: تصويتات عجبني/ماعجبنيش
- `data/cache.json`: كاش السيرفر (يتعاود يتبنى وحدو)

## الـAPI
`/api/meta`, `/api/feed?tab=videos|news&domain=`, `/api/stats?id=`, `/api/comments?id=`, `POST /api/feedback {key, vote}`, `/api/votes`, `POST /api/refresh`

## الخوارزمية (lib/rank.js)
وزن الحساب، المجال، الكلمات (Jaccard)، المدة/الشكل، الجدّة، الشعبية؛ التصويتات تضعف مع الوقت (نصف عمر 14 يوم)؛
ماعجبنيش = −1.5 ويخبي المشابه؛ 3 ماعجبنيش على نفس الحساب = يتبلوكا؛ كل 5 عناصر عنصر "تجربة".

## النشر (Docker)
    docker build -t rilzat . && docker run -p 8080:8080 -e VOTE_KEY=... -v rilzat:/data rilzat
المتغيرات في `.env.example`. `/healthz` للفحص. الداتا الأولية (accounts, seed, blocklist) داخل الصورة، والأخبار والفيديوهات تتجدد وحدها كل 30 دقيقة (السيرفر يخرج لـ youtube.com و news.google.com).

### Render (free)
`render.yaml` جاهز (Blueprint). الخطة المجانية: القرص مؤقت والخدمة تنعس بعد 15 دقيقة بلا زيارات (أول فتح بعدها ياخذ ~30-60 ثانية).
التصويتات تضيع عند إعادة النشر/إعادة التشغيل إلا إذا حطيت `UPSTASH_REDIS_REST_URL` و`UPSTASH_REDIS_REST_TOKEN` (Upstash Redis مجاني): السيرفر يحمّل ويحفظ التصويتات هناك تلقائيا.

### Fly.io
`fly.toml` جاهز، يحتاج بطاقة بنكية في الحساب وvolume (`fly volumes create rilzat_data --size 1`). مش مجاني بالكامل.

### ملاحظة
بلا Upstash ولا قرص دائم، الأخبار والفيديوهات ما تتأثرش (تتجدد), برك التصويتات تتصفر.

## المرحلة 0 (الأمان والحفظ)
- الدخول: `APP_PASSWORD` + `SESSION_SECRET` ⇒ كوكي جلسة آمنة. الرابط القديم `?k=` (VOTE_KEY) يبقى يخدم.
- الحفظ الدائم: `UPSTASH_REDIS_REST_URL/TOKEN` (البادئة `STORE_PREFIX`، افتراضيا `rilzat:`).
- التشفير: `DATA_KEY` (AES-256-GCM) في `lib/crypt.js`.
- الميزانية: `config/budget.json` (السقف 0$) و`lib/budget.js`.
- `npm test` للاختبارات، `npm run backup -- --env <ملف> --prefix rilzat:` للنسخة الاحتياطية.
- التفاصيل: `docs/phase0-report.md`، المواصفات: `docs/SPEC.md`.

## إدارة المجالات والمصادر (P1)
من شاشة «المجالات» ⇒ «⚙ إدارة المجالات والمصادر» (بعد الدخول بكلمة السر): ترتيب، تعديل الاسم، أرشفة/استرجاع، وكتم/حذف/استرجاع مصادر كل مجال. API: `POST /api/domains` (`edit`/`reorder`/`archive`/`restore`) و`GET|POST /api/sources`، كلها جلسة فقط. `DISABLE_REFRESH=1` يوقف التحديث من الشبكة (للاختبارات).

## قواعد المحتوى
فلتر السياسة/الرأي الديني والاستثناءات الاقتصادية: شوف [docs/content-rules.md](docs/content-rules.md).
الدخول، المفتاح القديم `VOTE_KEY` وكيفاش تطفيه، والحمايات: شوف [docs/security.md](docs/security.md).
اللغة: شوف [docs/i18n.md](docs/i18n.md). عدد الفيديوهات في الموقع الحي مقابل التجارب المحلية: شوف [docs/coverage.md](docs/coverage.md).
تحليل الفجوات لـV5 (Issue #2): شوف [docs/v5-gap.md](docs/v5-gap.md).
