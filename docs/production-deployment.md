# نشر إنتاج مغلق خلف Cloudflare Access

هذا **ليس إطلاقًا عامًا**. التنفيذ الحي مسؤولية الوكيل الرئيسي بعد مراجعة الكود وموافقة المالك؛ إعداد الأدوات واختبارها محليًا لا يمنحان إذنًا بالنشر.
لا تُفتح الخدمة للجمهور إلا بموافقة صريحة منفصلة من المالك. إعداد Turnstile والبريد أدناه لا يفتح العامل ولا يفعّل أي تجاوز للتحقق.

## الحدود والمتطلبات

- شغّل أدوات التحضير من جذر المشروع باستخدام Node.js ‏22 أو أحدث، مع حساب Cloudflare جاهز لدى المنفّذ المعتمد.
- المسار الوحيد للإنتاج: `E:\ZadLoop\TravelWithAbdalla-prod-stage`، واسم العامل `travel-with-abdallah`.
- الأصل الإنتاجي: `https://travel-with-abdallah.travelwithabdalla.workers.dev`، دون شرطة مائلة أخيرة.
- لا تغيّر إعداد TEST في المشروع أو مرحلة TEST. تستخدم مرحلة الإنتاج إعدادها واعتمادياتها المستقلة.
- تغيير النطاق الفرعي للحساب يغيّر أيضًا عنوان عامل TEST، الذي يظل محميًا وخارج نطاق هذه الأداة.
- لا تنسخ أي ملف `.env*` أو `.dev.vars*` إلى المرحلة. تُقرأ بيانات PROD من الملف الخارجي المعتمد عبر المحمّل المراجع؛ لا تُطبع ولا تُضاف إليه مفاتيح.
- أول مزامنة تنشئ علامة ملكية. لا تتبنَّ مجلدًا موجودًا بلا علامة، ولا تحذف محتوياته لتجاوز الرفض. تُرفض الروابط وjunctions غير المستثناة.
- التشغيل بلا أعلام يعرض خطة JSON غير متصلة فقط: `node scripts/prepare-prod-stage.mjs`.
- لا تجمع أوضاع `--sync` و`--build` و`--push-secrets` و`--push-gmail-secrets` و`--push-turnstile-secret`. لا توجد أداة نشر تلقائي ولا خيار لتغيير مسار المرحلة.
- العامل الإنتاجي موجود بالفعل وهو مغلق؛ نُفذت المزامنة والبناء والنشر ودفع السرّين الأساسيين سابقًا. لا تكرر دفعهما لمجرد إضافة إعداد البريد أو Turnstile.

## إعداد Turnstile والبريد بواسطة المالك

ينشئ المالك الملف الاختياري `E:\ZadLoop\TravelWithAbdalla-prod-public.json` كملف JSON عادي، لا كرابط، وبحجم أقصى 16 KiB. لا يُقبل إلا كائن بمفاتيح عامة اختيارية: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` و`EMAIL_PROVIDER` و`GMAIL_SENDER_EMAIL`؛ أي مفتاح آخر يُرفض. لا تضع فيه أسرارًا أو معرّف عميل Gmail. عند غيابه يبقى مفتاح الموقع فارغًا ولا تُضاف متغيرات المزود والمرسل.

1. من لوحة Cloudflare ضمن **Turnstile** ينشئ المالك widget مجانية، ويضيف hostname `travel-with-abdallah.travelwithabdalla.workers.dev` دون بروتوكول أو مسار، ويختار الوضع Managed. يحفظ **Site Key العامة فقط** في قيمة `NEXT_PUBLIC_TURNSTILE_SITE_KEY` داخل JSON. لا يحفظ Secret Key فيه ولا في أي ملف أو متغير بيئة أو وسيطة أمر.
2. للبريد يضيف `EMAIL_PROVIDER` بالقيمة `gmail` أو `resend`. عند اختيار Gmail يضيف `GMAIL_SENDER_EMAIL` بعنوان الحساب الذي فوّضه: عنوان Gmail واحد بأحرف صغيرة وأرقام ونقاط فقط، دون نقطتين متتاليتين أو نقطة في البداية أو النهاية. اختيار `resend` وحده لا يجهز اعتماداته ولا يغير `EMAIL_FROM` الفارغ.
3. **كل تغيير إعداد يستلزم `--sync` ثم `--build` ثم إعادة النشر** من المرحلة وفق الخطوات أدناه؛ مفتاح Turnstile العام يُضمَّن وقت البناء. لا يكفي تعديل JSON. يحافظ المالك على الإغلاق الحالي؛ لا يستخدم `--enable-workers-dev` إلا بعد تأكيد حماية Access.
4. بعد المزامنة والبناء وإعادة النشر، من طرفية المالك التفاعلية يدفع سر Turnstile:

   ```powershell
   node scripts/prepare-prod-stage.mjs --push-turnstile-secret
   ```

   يلصق المالك Secret Key عند إدخال Wrangler ثم يؤكد الإدخال. يُورَّث stdin مباشرة من الطرفية؛ لا تقرأ الأداة القيمة ولا تلتقطها أو تخزنها. يُرفض stdin غير التفاعلي. تُحجب مخرجات العملية ويظهر كود الخروج فقط؛ لا تمرر السر بأنبوب أو ملف أو وسيطة.
5. **قبل دفع Gmail** ينقل المالك تطبيق Google OAuth إلى حالة **Production** في Google Cloud، ثم ينقل بنفسه ملف الرمز القديم `E:\ZadLoop\TravelWithAbdalla-gmail-oauth-token.json` إلى مكان آمن خارج المشروع والمرحلة؛ أداة التفويض لا تستبدل ملفًا موجودًا. بعدها فقط ينشئ رمز refresh token جديدًا من جذر المشروع:

   ```powershell
   node scripts/authorize-gmail-local.mjs --authorize
   ```

   يستخدم حساب Gmail نفسه المحدد في `GMAIL_SENDER_EMAIL`. لا يطبع محتويات ملفات الاعتماد ولا ينسخها إلى المرحلة. علامة `testOnly` في المستند صيغة الأداة الحالية وليست دليلًا على حالة التطبيق في Google؛ تأكيد Production مسؤولية المالك. تبقى مراجعة العمر الأقصى سبعة أيام والنطاق وربط العميل إلزامية حتى لرمز أُنشئ بعد نقل التطبيق إلى Production.
6. بعد توفر `EMAIL_PROVIDER: "gmail"` والمرسل في JSON، والمزامنة والبناء وإعادة النشر، يدفع المالك الأسرار من الملفين المحليين المراجعين:

   ```powershell
   node scripts/prepare-prod-stage.mjs --push-gmail-secrets
   ```

   تُقرأ بيانات العميل من `E:\ZadLoop\TravelWithAbdalla-gmail-oauth-client.json` والرمز من الملف الجديد أعلاه. تُرسل `GMAIL_CLIENT_ID` ثم `GMAIL_CLIENT_SECRET` ثم `GMAIL_REFRESH_TOKEN` عبر stdin فقط، لا عبر الملفات أو الوسائط أو البيئة أو السجلات. تتوقف الأداة عند أول فشل وتعرض الأسماء وأكواد الخروج فقط. لا ترسل هذه الخطوة بريدًا ولا تتحقق من التسليم.

## الترتيب الإلزامي بعد الموافقة

1. من جذر المشروع، أنشئ أو حدّث مرحلة الإنتاج وهي مغلقة:

   ```powershell
   node scripts/prepare-prod-stage.mjs --sync
   ```

   يكون `workers_dev` و`preview_urls` بالقيمة `false`. تزيل المزامنة الملفات القديمة مع الحفاظ على الاعتماديات ومخرجات البناء وحالة Wrangler؛ لذلك يظل البناء اللاحق إلزاميًا.

2. ابنِ داخل المرحلة ببيئة عامة معزولة:

   ```powershell
   node scripts/prepare-prod-stage.mjs --build
   ```

   تُشغّل الأداة `npm ci --include=dev` فقط إن لم توجد `node_modules` في المرحلة، ثم `npm run build:cloudflare`. تصل القيم العامة إلى بيئة Next.js وقت البناء. تفشل الخطوة عند وجود مفتاح الخدمة أو مرجع TEST في أي ملف ضمن `.cloudflare-build`؛ لا تُنشر نتائج فاشلة.

3. انتقل إلى المرحلة، اختبر حزمة النشر ثم انشر وهي غير متاحة عبر `workers.dev`:

   ```powershell
   Set-Location 'E:\ZadLoop\TravelWithAbdalla-prod-stage'
   npx wrangler deploy --dry-run --config wrangler.jsonc
   npx wrangler deploy --config wrangler.jsonc
   ```

   يجب أن يبقى `workers_dev: false`. لا تضف نطاقًا مخصصًا أو route عامًا؛ العامل غير قابل للوصول عبر مساره الافتراضي في هذه المرحلة. لا تنتقل للخطوة التالية عند فشل أي أمر.

4. ارجع إلى جذر المشروع وادفع السرّين فقط:

   ```powershell
   Set-Location 'D:\Technical\VibeCoding\ZadLoop\TravelWithAbdalla'
   node scripts/prepare-prod-stage.mjs --push-secrets
   ```

   يُرسل `SUPABASE_SERVICE_ROLE_KEY` من الملف المعتمد، ويُولّد `BOOKING_VIEW_SECRET` من 32 بايت عشوائية في الذاكرة. تُمرّر القيم عبر stdin، لا عبر الوسائط أو الملفات أو السجلات. إعادة الأمر تدوّر سر عرض الحجوزات؛ لا تكرره دون قصد. المخرجات أسماء وأكواد خروج فقط.

5. يتولى المالك من لوحة Cloudflare تفعيل Cloudflare Access لمسار `workers.dev` للعامل **`travel-with-abdallah`**، أو يؤكد حماية الحساب الشاملة «protect all Workers». لا يكفي وجود تطبيق Access آخر أو حماية عامل TEST. يجب تأكيد الحماية قبل تمكين المسار.

6. بعد تأكيد المالك للحماية، من جذر المشروع ثم المرحلة:

   ```powershell
   node scripts/prepare-prod-stage.mjs --sync --enable-workers-dev
   node scripts/prepare-prod-stage.mjs --build
   Set-Location 'E:\ZadLoop\TravelWithAbdalla-prod-stage'
   npx wrangler deploy --dry-run --config wrangler.jsonc
   npx wrangler deploy --config wrangler.jsonc
   ```

   يُسمح بـ `--enable-workers-dev` مع `--sync` فقط وبعد تأكيد Access. إعادة `--sync` بدونه تعيد إعداد المسار إلى الإغلاق، لكن تعديل الإعداد المحلي وحده لا يغيّر نشرًا قائمًا.

7. من عميل مجهول بلا جلسة أو cookies أو رموز خدمة، اختبر دون تتبع التحويلات:

   ```powershell
   curl.exe -sS -o NUL -D - 'https://travel-with-abdallah.travelwithabdalla.workers.dev/'
   curl.exe -sS -o NUL -D - 'https://travel-with-abdallah.travelwithabdalla.workers.dev/en'
   curl.exe -sS -o NUL -D - 'https://travel-with-abdallah.travelwithabdalla.workers.dev/admin/login'
   ```

   يجب أن يعيد كل مسار **302** مع `Location` إلى مضيف ينتهي بـ `.cloudflareaccess.com` عبر HTTPS. استجابة 200 أو تحويل دخول داخلي ليست حماية Access. عند الفشل، لا تتابع؛ عطّل المسار من اللوحة أو أعد نشر الإعداد المغلق بالتنسيق مع المالك.

8. يضبط المالك في Supabase PROD ضمن Auth إعداد **Site URL** على:

   ```text
   https://travel-with-abdallah.travelwithabdalla.workers.dev
   ```

   ويضيف عنوان التحويل المسموح:

   ```text
   https://travel-with-abdallah.travelwithabdalla.workers.dev/admin/**
   ```

تظل الخدمة مغلقة خلف Access بعد هذه الخطوات. لا تنشر أسرارًا أو مخرجات بيئة في تقرير التنفيذ، ولا تعتبر نجاح البناء أو النشر موافقة على فتح عام أو جاهزية البريد وTurnstile.
