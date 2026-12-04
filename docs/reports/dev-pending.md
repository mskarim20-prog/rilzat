# على dev، ما زال ما تنشرش (يحتاج موافقة المالك)

| كوميت | المحتوى |
|---|---|
| `1a1bddd` | ValueScore /100 بالقواعد (F-04) + تصليح regex EDU (كان يطابق كلشي) + SW v18 |
| (التالي) | المشاريع والأهداف مبنية ومطفية (F-25/F-21)، بلا اختيار تخزين |

التراجع بعد النشر: Render rollback لـ`ae017a4` (`dep-dc8kap0m7kps73fqd07g`).
- ValueScore في التقرير الأسبوعي (جودة لي تتفرج فيه) + حماية دفاعية في `valueScore`.
- F-30: المحفوظات متزامنة بين الأجهزة (`/api/saved`، المالك برك).
- مقاومة التافه: «أقوى محتوى فقط» يحتاج ValueScore ≥45.

> ملاحظة 11:46: ValueScore + تصليح EDU + المشاريع المطفية (حتى `21c3331`) راهم في الموقع الحي. الباقي فوق `21c3331` (التقرير/المحفوظات/مقاومة التافه) مازال على `dev` برك.

> ملاحظة 11:55: كل شي حتى `43fb413` راهو في الموقع الحي. فوقو على `dev` برك: رسالة كي يفشل تجديد الفيد بعد الدخول.
- F-24 (قواعد): مواضيع كل عنصر + «مرتبط بهذا في الفيد». SW v20.

> ملاحظة 12:09: كل شي حتى `2e5e1ea` راهو في الموقع الحي. فوقو على `dev` برك: خريطة المواضيع في التقرير (F-16 قواعد) + SW v21.

> ملاحظة 12:17: كل شي حتى `1373d10` راهو في الموقع الحي. ما كاين والو جديد على `dev` فوقو.

> ملاحظة 12:25: فوق `1373d10` على `dev` (ما تنشرش، يحتاج موافقة):
- `f52edd6` تصليح ضياع صامت: تصويت على عنصر خرج من الكاش كان يتنحّى ويرجع `persisted:true`. درك يتسجل بالحد الأدنى (`partial:true`). الإعدادات تبيّن قداش إشارة ما تسجلتش كي ما تكونش داخل. SW v22.
- `72efa4d` فلتر الموضوع في الفيد (F-31): اضغط على موضوع في «علاش هذا؟» ولا في خريطة المواضيع.

> ملاحظة 12:30: كل شي حتى `64e74dc` راهو في الموقع الحي (main `22b3421`). فوقو على `dev` برك: التصويتات `partial` ما تعلّمش الترتيب (مراجعة #21، finding medium) — ما فيهاش قناة/مجال/عنوان وكانت تزيد ميل «طويل».

> ملاحظة 13:40: على `dev` فوق `1e94bdb`، ما تنشرش (يحتاج موافقة): فيديوهات البوت (تيك توك) تبان حتى للرابط الخاص `?k=` (قرار المالك 13:33). الزوار بلا دخول ما يشوفوهمش، وواجهات الإدارة تبقى بكلمة السر. بلا تغيير في `public/` (الواجهة نفسها) ⇒ SW يبقى v24.

> ملاحظة 13:50: `866c0aa` نُشر (main `25ed795`) لكن واجهة الهاتف ما كانتش تبعث المفتاح في طلبات الفيد (GET)، فالرابط الخاص `?k=` ما يورّيش التيك توك فعليا. التصليح على `dev` فقط: `feedOpt()` في `public/app.js` يبعث `x-vote-key` مع كل `/api/feed`، وSW v25. ما تنشرش بلا موافقة. مفحوص بمتصفح 390×844 محلي: بالرابط الخاص يبان الكارت مع «🤖 اختارها البوت» و«علاش يفيدك»، والزائر 0.

> ملاحظة 15:40 (شكوى المالك 15:28 «السيرفر فاق بصح ما جاش الفيد»): على `dev` فقط، ما تنشرش بلا موافقة. السبب: Render المجاني رقد السيرفر وفاق 15:26:49؛ `/api/meta` نجح، لكن أول طلب `/api/feed` طاح/بطى أثناء الإقلاع والتطبيق كان يوقف من **أول فشل** (بلا إعادة)، والـSW كان يرجّع رد فارغ كي ما كانش نسخة في الكاش (بعد v25 الكاش جديد). السيرفر نفسو سليم (لا أخطاء، لا crash، الفيد 200 للزائر/المفتاح). التصليح: `loadFeeds` يعاود حتى 4 مرات (~2 دقايق، 45 ثانية لكل طلب) على أخطاء الشبكة/5xx/429، والأخبار وحدها ما توقفش الفيد؛ SW يرجّع 503 JSON بدل رد فارغ. SW v26. تست سلوكي + فحص متصفح محلي 390×844 بالرابط الخاص (فشلين ثم نجاح ⇒ الفيد يبان؛ الكود القديم يطيح من أول فشل).

> ملاحظة 16:35 (دفعة «اكمل العمل»): على `dev` فقط، ما تنشرش بلا موافقة. وصول: الورقة السفلية (الإعدادات، المجالات…) ولّات نافذة حقيقية: التركيز يدخلها، Tab ما يخرجش منها، Escape يسكّرها، والتركيز يرجع للزر لي حلّها، ومغلقة = `inert` (ما تتفوكسش بلوحة المفاتيح). SW v27.

> ملاحظة 16:50: سرعة الفيد الدافئ على `dev`: ~95ms ⇒ ~20ms للطلب (نفس الترتيب والنتائج بالضبط، مقارنة قبل/بعد على الكاش الحقيقي): حفظ نتيجة فلتر السياسة لكل نص (WeakMap بالقواعد، حد 6000) وحفظ مجموعات الكلمات في jaccard. اختبار p95<300ms (SPEC §3) + تكافؤ النتائج في `test/p17-perf.test.js`. يخفف الضغط كي يفيق السيرفر المجاني.

> ملاحظة 16:30: على `dev` فقط، ما تنشرش بلا موافقة (تحت v27). «التطبيق ما يحلش» كي السيرفر راقد: محاكاة ترقية v25→v26 في متصفح بجلسة دائمة (SW مثبّت) تبين الترقية سليمة؛ المشكل الحقيقي هو الانتظار حتى يفيق Render (30-60 ثانية+ والشاشة تبقى «نحضّرو الفيد»). التصليح: (1) **فتح فوري من آخر فيد**: التطبيق يحفظ آخر فيد ناجح في الجهاز (حتى 24 ساعة، ≤1.5MB)، وكي السيرفر ما يردش في 2.5 ثانية يبان الفيد القديم مع «السيرفر قاعد يفيق» ويتجدد وحدو؛ يتمسح عند حذف المفتاح/الخروج/403، ما يتقطعش على لي بدا يتفرج. (2) SW: التثبيت بـ`cache:'reload'` باش ما يتثبتش index.html قديم من كاش المتصفح (max-age=300) داخل الكاش الجديد. اختبارات `p18-snapshot` و`p19-sw` + متصفح محلي (السيرفر محبوس ⇒ الفيد يبان في 3 ثواني ثم يتجدد).

> ملاحظة 18:10 («التطبيق ما يتحلش» على تيليفون المالك، v26 وv27): على `dev` فقط (v28)، ما تنشرش بلا موافقة. وجدت 4 أسباب حقيقية تخلي التطبيق شاشة بيضا ولا شاشة بداية تدور للأبد (مفحوصة في متصفح بمحاكاة Samsung S23، والكود القديم يطيح في الأربعة): (1) **خط قوقل كان يوقف رسم الشاشة**: `<link>` في الـhead يحبس أول رسم، وإذا قوقل بطيء ولا محجوب في الشبكة ⇒ شاشة بيضا (20 ثانية وزيادة بلا حتى رسم). دركا الخط يتزاد من app.js بعد ما تبان الشاشة. (2) `rilzat:saved` في الجهاز إذا ماشي قائمة (نسخة قديمة/تلف) ⇒ `S.saved.some is not a function` والشاشة تبقى تدور في كل فتحة. (3) نسخة الفيد المحفوظة إذا فيها عناصر خايبة ⇒ نفس المشكل، وبما أنها محفوظة في الجهاز تبقى في كل فتحة. (4) أي خطأ JS آخر ما كان يبان. الإصلاح: تنظيف بيانات الجهاز كي تتقرا، نسخة الفيد التالفة تتمسح ونستناو السيرفر عادي، ونسخة الفيد ما تتحفظش إلا بعد رسم ناجح، وأي خطأ والشاشة مازالت ⇒ رسالة الخطأ + زر «إصلاح» (يمسح نسخة الفيد والكاش ويعاود، يخلي المفتاح والمحفوظات). اختبار `p20-open-failsafe`.

> ملاحظة 18:50 (تصويرة المالك 18:35: «السيرفر فاق بصح ما جاش الفيد. عاود.» في Chrome): على `dev` فقط (v29)، ما تنشرش بلا موافقة. **السبب:** الرابط الخاص كي يتنسخ من الدردشة (نص عربي RTL) يقدر يجيب معاه حرف مخفي (U+200F/U+200E/U+200B) في آخر `?k=`؛ التطبيق كان يخزن المفتاح كيما هو، ومن v25 (`d4cb04e`) الفيد يبعث المفتاح في رأس `x-vote-key` ⇒ المتصفح يرفض الطلب (TypeError) قبل ما يخرج، `/api/meta` (بلا مفتاح) ينجح والفيد يطيح 4 مرات ⇒ نفس الرسالة بالضبط. مفحوص في متصفح بمحاكاة S23 على الموقع الحي (v28): يعاود نفس الشاشة. **الإصلاح:** `cleanKey` يحيد أي حرف ماشي لاتيني مطبوع من المفتاح كي يدخل (الرابط/الإدخال) وكي يتقرا (يصلّح المفتاح المخزون وحدو)، وإذا رأس المفتاح رافضو المتصفح نحيدو ونكملو بلا مفتاح بدل ما نطيحو؛ شاشات الخطأ تكتب السبب (HTTP xxx / انتهى الوقت / TypeError…) والنسخة. اختبار `p21-key-clean`.

## v30 — swipe between videos like TikTok (owner 12:35: «ماهمش يتبدلوا الفديوات كيف التيك توك»)
- Root cause (reproduced with S23-sized touch emulation): TikTok/Instagram cards embed a cross-origin iframe that covers most of the card (z-index 4); a swipe that starts on it is swallowed by the embed and never scrolls the feed. The iframe was also fixed to 100% of a box that overlapped the info block (title/«علاش يفيدك») and hid the embed's own buttons.
- Second cause: native mandatory snap needs >50% drag or a fling; a clear but short swipe (~370px) snapped back to the same video (stalled after 2–3 swipes in the emulator).
- Fix (dev only): transparent swipe bands (top/bottom) + a cover with a «اضغط باش تتحكم في الفيديو» button on embed cards (tap = interact with the embed, bands still swipe); embed scaled (360×640 virtual) to fit between top bar and info; short-swipe assist (>=40px) that advances exactly one video after the native snap settles; SW/assets v30; test p22-swipe.
- Not verifiable here: real TikTok player touch behaviour (headless gets the "Watch now" fallback), iOS/WebKit, real GPU fling feel.

## v31 — audit fixes (owner 16:10 «شوف الخلل»; on top of v30 baa061c)
- Image weight: thumbnails + blurred backgrounds load only for the current card ±3 (loadNear). Local Lighthouse mobile: LCP 13.0→4.1 s, Speed Index 16.6→4.5 s, total 11.7→3.7 MB, ytimg requests 112→8.
- Ranking: +8 when the item has a real «why» line, +6 for an Arabic title, −10 for brand/corporate channels with a non-Arabic title; corporate never in the first 3 and max 2 in 20; identical titles deduped (best kept). Deterministic.
- YouTube embed errors 100/101/150 hide that video on the device for 14 days (no embeddability data server-side, so cannot be pre-filtered).
- Generic «ليش جبتلي هذا؟» sentences are hidden (no LLM); specific ones stay. aria-hidden on the swipe bands.
- Known: CLS 0.096 in Lighthouse comes from the splash hiding; v30/v31 FCP unchanged.

## v31.1 (server-only) — halal rule: no leverage/CFD broker promotion
- `lib/rules.js`: `BLOCKED_VIDEO_IDS` (r61Ud52GFVI: description has an XTB CFD referral link) + `brokerLink()` host check over URLs in the description (xtb, etoro, exness, xm.com, icmarkets, plus500, binance, avatrade, fxpro, pepperstone, roboforex, hfm, octafx, olymptrade, iqoption, quotex, pocketoption, bybit). Hooked in `applyContentRules` (refresh + feed) for non-news. No network calls; shortened links (bit.ly…) and plain-text mentions are not detected by design.
- Public assets unchanged, label stays v31.
