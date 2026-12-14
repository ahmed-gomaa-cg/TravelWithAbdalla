# تجهيز استضافة اختبار مجانية على Cloudflare Workers

> **تحديث الحالة — 2026-11-02:** نُشرت نسخة TEST فعلية على `workers.dev` وهي محمية بالكامل بـCloudflare Access؛ لم تُفتح للجمهور ولا تمثل إطلاقًا أو قبول إنتاج. راجع [تقرير جاهزية الإطلاق](launch-readiness.md) للحالة الحالية والعوائق. الفقرة التاريخية التالية تصف وقت كتابة الدليل الأصلي ولم تُعد كتابتها بأثر رجعي.

> **الحالة الحالية وقت كتابة الدليل الأصلي:** هذا المستودع مُجهَّز للبناء والمعاينة المحلية فقط. لم يُنشأ حساب Cloudflare، ولم يحدث تسجيل دخول أو رفع أو نشر، ولم يُنشأ عنوان عام. لا تُرسل أي رابط لعميل على أساس أن الاستضافة تحققت؛ يلزم اختبار سحابي فعلي لاحقًا.

## لماذا هذا المسار؟

الموقع ليس static export: يستخدم Next.js App Router وSSR وRoute Handlers وServer Actions و`proxy.ts` وSupabase Auth/Storage. لذلك المسار هنا هو Cloudflare Workers مع `@opennextjs/cloudflare`، وليس Cloudflare Pages static ولا Vercel Hobby (شروط Hobby تقصر الاستخدام على غير التجاري).

الإصدارات المثبتة بدقة:

- `next@16.4.2`.
- `@opennextjs/cloudflare@1.20.15`؛ نطاق peer المعلن هو `next >=15.5.28 <16 || >=16.4.1`، فيشمل `16.4.2`.
- `wrangler@4.156.0`، ويتطلب Node.js `>=22.0.0`.

تنبيه زمني: توصي Cloudflare حاليًا بـ vinext للمشروعات الجديدة، لكنها ما زالت توثّق OpenNext للمشروعات القائمة. اختير OpenNext هنا لأن المطلوب صراحةً هو المسار الرسمي الحالي لـ `@opennextjs/cloudflare` مع أقل تغيير ممكن، لا إعادة تنفيذ التطبيق على vinext beta.

## ما الذي تدعمه المنصة وما الذي يحتاج إثباتًا سحابيًا؟

وفق [دليل OpenNext الرسمي لدى Cloudflare](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/)، App Router وSSR وRoute Handlers وServer Components وServer Actions وMiddleware وImage Optimization مدعومة. هذا يطابق بنية المشروع.

- `proxy.ts` يستخدم next-intl وSupabase عبر HTTP ولا يستورد Node APIs، لكن OpenNext صنّفه أثناء البناء كـ Node.js middleware وأصدر تحذيرًا بأن دعمه على Cloudflare تجريبي وغير مُصان رسميًا. نجحت المعاينة المحلية في توجيه اللغات وصفحة الإدارة، لكن هذا يظل عائق توافق يجب اختباره على Worker مستضاف قبل اعتبار الموقع كاملًا.
- الحجز والإدارة وSupabase تستخدم `fetch`/Web APIs، مع `node:crypto` لتوقيع cookie. [Cloudflare توثق دعم crypto](https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/) مع `nodejs_compat`.
- تصدير XLSX يستخدم `node:zlib`، وهو [موثق في Workers](https://developers.cloudflare.com/workers/runtime-apis/nodejs/zlib/)، لكن التصدير الكبير قد يتجاوز CPU المجاني.
- صور OG الديناميكية تستخدم `next/og` وتقرأ الخط والأيقونة من `ASSETS` binding على Workers، مع fallback إلى `node:fs` في Next.js العادي. compatibility date المختار أحدث من `2025-09-01` الذي يفعّل [نظام الملفات الافتراضي في Workers](https://developers.cloudflare.com/workers/runtime-apis/nodejs/fs/). أعادت المعاينة المحلية PNG صحيحًا للعربية والإنجليزية، لكن يجب تكرار الاختبار على Worker المستضاف.
- `next/image` مرتبط بـ Cloudflare Images. الخطة المجانية تسمح حتى 5,000 unique transformations شهريًا؛ بعد ذلك تستمر التحويلات المخبأة وتفشل التحويلات الجديدة بخطأ `9422` دون رسوم. راجع [Images pricing](https://developers.cloudflare.com/images/pricing/).
- لم نفعّل R2/ISR cache؛ التطبيق الديناميكي لا يحتاجه للاختبار، وتجنبه يلغي موردًا وحصة عمليات إضافية. لا توصف هذه التهيئة بأنها ISR دائم متعدد النُسخ.

## حدود «مجاني تمامًا» المهمة

بحسب [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) و[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)، الخطة المجانية تشمل 100,000 Worker requests يوميًا، و10ms CPU لكل استدعاء، و128MB ذاكرة، و50 subrequests، و6 اتصالات خارجية متزامنة، و64 متغيرًا/سرًا، وحزمة Worker حتى 64MiB. طلبات static assets مجانية وغير محدودة.

هذا ليس ضمانًا أن كل عملية في الموقع ستبقى داخل 10ms. وثائق Cloudflare نفسها تقول إن SSR أو auth أو parsing ثقيل يستهلك عادة 10–20ms؛ لذلك OG وSSR وتصدير XLSX خصوصًا قد يظهر لها `Error 1102` على الخطة المجانية. لا يوجد إعداد يرفع حد CPU المجاني؛ الحل وقتها تحسين المسار أو قبول أن Cloudflare Workers Free لا يشغّل تلك الوظيفة كاملة. لا تشترِ خطة أثناء هذا الاختبار.

Turnstile نفسه مجاني حتى 20 widgets و10 hostnames لكل widget مع challenges غير محدودة وفق [Turnstile plans](https://developers.cloudflare.com/turnstile/plans/).

`npm audit --omit=dev` لا يبلغ عن ثغرات runtime. الفحص الكامل يبلغ عن 19 ملاحظة في أدوات التطوير فقط (4 high و15 moderate)، أساسًا في سلسلة OpenNext وESLint؛ اقتراح npm الحالي «للإصلاح» يرجع إلى إصدارات قديمة وغير متوافقة، لذلك لم يُشغّل `npm audit fix --force`. أعد فحص تحديثات الأدوات قبل النشر الفعلي.

## بوابة الأمان قبل أول رفع

`noindex` ليس حماية. عنوان `workers.dev` عام ويمكن لأي شخص الوصول إليه ما لم تحمه Access.

تؤكد [وثائق Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) أن Access يمكنه حماية Worker كاملًا، ويشمل routes وCustom Domains و`workers.dev` وpreview URLs. كما يمكن حماية **كل Workers الحالية والمستقبلية** في الحساب. استخدم ذلك قبل أول رفع حتى لا توجد نافذة يصبح فيها الحجز أو الإدارة عامًا:

1. أنشئ حساب Cloudflare مجانيًا وفعّل 2FA، ثم أنشئ Zero Trust organization واختر الخطة المجانية فقط.
2. من **Workers & Pages > Protect all Workers** اختر **Enable Access > All traffic**.
3. أنشئ Allow policy لحساب Cloudflare الخاص بالمالك أو لبريد اختبار محدد، ولا تستخدم Bypass/Everyone.
4. اختبر لاحقًا من نافذة خاصة أن الطلب غير المسجل يعرض Access ولا يصل إلى الموقع.
5. إذا لم يظهر خيار حماية كل Workers في واجهة الحساب، فالبديل المجاني الدقيق هو إنشاء self-hosted Access application للـ hostname الكامل `travel-with-abdallah-test.<account-subdomain>.workers.dev` قبل تمكين الكتابة. لا تُفعّل أسرار Supabase الكتابية قبل نجاح هذا الاختبار.

Worker-level Access يدعم `workers.dev` مباشرة؛ لذلك لا يلزم شراء domain للاختبار. التطبيق لا يستخدم WebSockets، فلا ينطبق قيد Worker-level Access الخاص بها.

## متغيرات البناء والتشغيل

استخدم عنوان HTTPS النهائي حرفيًا بلا `/` أخيرة، مثل `https://travel-with-abdallah-test.<account-subdomain>.workers.dev`. لا تستخدم placeholder عند البناء النهائي.

قيم آمنة للعرض في المتصفح، لكنها مطلوبة في **build environment** لأن Next.js يضمّن `NEXT_PUBLIC_*`:

- `NEXT_PUBLIC_SITE_URL`: عنوان HTTPS النهائي، للـ canonical وOG وsitemap وروابط auth.
- `NEXT_PUBLIC_SUPABASE_URL`: عنوان مشروع Supabase الاختباري.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: anon/publishable key فقط؛ تبقى الحماية الفعلية مسؤولية RLS.
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: site key للـ widget المرتبط بالـ hostname المستضاف.

أضف القيم العامة نفسها في **Workers & Pages > Worker > Settings > Variables and Secrets** كـ text variables وقت الإعداد الخارجي. أضف القيم التالية كـ encrypted secrets فقط:

- `SUPABASE_SERVICE_ROLE_KEY` — سري جدًا ويتجاوز RLS.
- `BOOKING_VIEW_SECRET` — قيمة عشوائية طويلة لتوقيع cookie عرض الحجز.
- `TURNSTILE_SECRET_KEY` — secret الخاص بالـ widget.
- `RESEND_API_KEY` — اختياري؛ لا تضفه إن لم تجهز Resend.

`EMAIL_FROM` text variable اختياري مع Resend. بقاء `RESEND_API_KEY` و`EMAIL_FROM` فارغين يعني أن الحجز يمكن أن يعمل لكن إشعارات البريد **غير مكتملة**. لا تضف `TURNSTILE_BYPASS_FOR_LOCAL_TESTING` إلى Cloudflare مطلقًا، ولا تضف `ADMIN_DEMO_SECRET` بغرض فتح الإدارة المستضافة.

### تحذير مهم بشأن `.env.local`

OpenNext يضمّن ملفات `.env*` في `.cloudflare-build/.open-next/worker.js` لمحاكاة Next.js. لذلك:

- ناتج البناء المحلي الحالي قد يحتوي مفاتيح Supabase الاختبارية، وهو ignored محليًا ولا يجوز رفعه أو نسخه أو إرساله.
- لا تشغّل deploy على ناتج بُني بينما `.env.local` الحالية موجودة.
- البناء الذي سيُرفع لاحقًا يجب أن يتم في clean build environment لا تحتوي `.env.local`، مع تمرير القيم العامة الأربع أعلاه في بيئة البناء، والأسرار في Cloudflare Dashboard فقط.
- `.cloudflare-build/` و`.open-next/` و`.wrangler/` و`.dev.vars*` مستبعدة من التتبع. لا تنشئ ملف أسرار متتبعًا.
- Cloudflare build منفصل عن `.next` العادي، فلا يمس خادم `next dev` الجاري. وجود junction محلي إلى قرص آخر مجرد معالجة لمساحة الجهاز الحالي وليس جزءًا من المشروع.

## إعداد Supabase وTurnstile بعد معرفة العنوان

لا تغيّر schedules أو data أو prices أو policies أو owner accounts.

1. في Supabase **Authentication > URL Configuration** اجعل Site URL هو `NEXT_PUBLIC_SITE_URL` نفسه.
2. أضف Redirect URL يغطي `NEXT_PUBLIC_SITE_URL/admin/**`، ثم اختبر login وforgot password وset password وauth confirm.
3. راجع أن RLS مفعلة كما هي وأن المفتاح الموضوع في المتصفح anon فقط.
4. في Cloudflare Turnstile أنشئ Free widget وأضف hostname دون protocol أو path: `travel-with-abdallah-test.<account-subdomain>.workers.dev`.
5. ضع site key ضمن متغيرات البناء/Worker العامة، والsecret كـ encrypted secret.
6. لا تختبر أي create booking حقيقي حتى تنجح حماية Access من نافذة خاصة وينجح Turnstile على العنوان المستضاف.

## الفحوص المحلية

لا تتطلب الفحوص الأساسية حساب Cloudflare أو كتابة في قاعدة البيانات:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run seed:check
npm run build:cloudflare
```

بعد نجاح `npm run build:cloudflare` يمكن تشغيل المعاينة المحلية فقط على `127.0.0.1:8788` (اختير منفذ مختلف عن 8787 و3000):

```powershell
npm run preview:cloudflare
```

أوقفها بـ `Ctrl+C`. لا تعتبر المعاينة المحلية إثبات استضافة، ولا تختبر DB writes. افحص محليًا `/ar` و`/en` و`/admin/login` وملفات static، ثم مساري OG. وظائف Cloudflare Images الفعلية وAccess لا يمكن إثباتها محليًا بالكامل.

## فحوص السحابة المطلوبة بعد موافقة نشر منفصلة

هذه قائمة للمرحلة التالية فقط، بعد أن يطلب المالك صراحة إنشاء/تسجيل دخول حساب الاستضافة ويُفعّل Access قبل الرفع:

1. شغّل clean Cloudflare build بدون `.env.local`، ثم dry-run للحجم قبل أي رفع: `npx wrangler deploy --dry-run --outdir .wrangler/dry-run`.
2. تأكد أن الحجم غير المضغوط أقل من 64MiB وأن startup time أقل من ثانية.
3. ارفع فقط بعد موافقة منفصلة؛ لا يوجد `deploy:cloudflare` script في المشروع عمدًا.
4. اختبر Access أولًا من نافذة خاصة: يجب ألا تصل إلى HTML الموقع أو assets الحساسة دون تسجيل.
5. اختبر العربية والإنجليزية، SSR، redirects/canonical/sitemap/robots، تسجيل دخول الإدارة وتجديد الجلسة، CRUD على بيانات اختبار فقط، Storage public/private signed URL، الحجز/الاستعلام مع Turnstile، وعرض الحجز بالـ signed cookie.
6. اختبر `/api/og/ar` و`/api/og/en` ومسار OG لرحلة، و`/_next/image` لصورة Unsplash وصورة Supabase.
7. اختبر CSV وXLSX صغيرين وراقب `Exceeded CPU Time`; لا تسم نجاح التصدير الكبير دون اختباره.
8. راقب Workers Metrics للـ `1102` و`1027`، وTurnstile Analytics، وSupabase logs دون حفظ logs حساسة في المستودع.
9. اختبر إرسال البريد فقط إن ضُبط Resend؛ خلاف ذلك سجّل الإشعارات البريدية كميزة غير مكتملة لا كنجاح.

## حد التوقف الحالي

**توقف هنا.** لا تنفذ `wrangler login` أو upload/deploy، ولا تنشئ API token أو public address، ولا ترفع `.cloudflare-build/.open-next` الحالية. الخطوة الخارجية التالية تحتاج طلبًا صريحًا من المالك لإنشاء/تسجيل دخول حساب Cloudflare، ثم تنفيذ Access وTurnstile والمتغيرات قبل أي اختبار كتابة مستضاف.

## المراجع

- [Cloudflare OpenNext adapter](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/)
- [Cloudflare Next.js guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/)
- [OpenNext for Cloudflare](https://opennext.js.org/cloudflare/get-started)
- [Workers Free pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)
- [Cloudflare Images pricing](https://developers.cloudflare.com/images/pricing/)
- [Turnstile plans](https://developers.cloudflare.com/turnstile/plans/)
- [Vercel Hobby restrictions](https://vercel.com/docs/plans/hobby)
