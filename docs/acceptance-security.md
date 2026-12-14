# تدقيق STEP 6 المحلي: المصدر والأمن وأدلة القبول

**النطاق:** تدقيق محلي للشفرة وSQL والاختبارات في `TravelWithAbdalla` فقط، من دون إصلاحات تطبيق أو نشر أو اتصال بخدمات Supabase/Resend/Cloudflare. لا تمثل هذه الوثيقة موافقة إطلاق أو ادعاء جاهزية إنتاج.

**حالة مساحة العمل:** ليست مستودع Git، لذلك لا توجد مقارنة diff موثوقة لتعيين تعديلات المستخدم/العاملين الآخرين. لم تُمس ملفات التطبيق أو الاختبارات أو migrations أو `.env*` أو manifests/lockfiles أو ملفات تدقيق المتصفح. أنشأ هذا التدقيق فقط هذه الوثيقة و[أدلة المرحلة الأمنية](../artifacts/phase1-security/).

## الأدلة المنفذة

| الأمر المنفذ حرفيًا | الخروج | الدليل |
| --- | ---: | --- |
| `npm run typecheck` | 0 | نجح `tsc --noEmit`. |
| `npm run lint` | 0 | نجح `eslint .`. |
| `npm test` | 0 | **336/336** ناجح؛ 0 فاشل/ملغى/متخطى. |
| `npm run seed:check` | 0 | ملفات seed المولدة محدثة. |
| `npm run test:db:local` | 0 | PGlite طبق 14 migration و`seed.sql` واختبارات SQL المرقمة. |
| `npm audit --omit=dev --json` | 0 | 0 vulnerabilities للإنتاج؛ JSON المحفوظ [هنا](../artifacts/phase1-security/npm-audit-omit-dev.json). |

السجل المختصر، بما فيه الأوامر والحالات والأعداد، في [commands.md](../artifacts/phase1-security/commands.md). نتيجة `npm audit` نقطة زمنية في registry وليست برهانًا على انعدام قابلية الاستغلال ولا تصريحًا لتشغيل `npm audit fix`.

**غير منفذ عمدًا:** `npm run test:db` لأن `TEST_DATABASE_URL` غير متاح لقاعدة PostgreSQL قابلة للتصرف ومخوّلة؛ سكربت المشروع نفسه يصنف ذلك `NOT RUN` ([run-sql-tests.mjs:12–21](../scripts/run-sql-tests.mjs#L12-L21)). لم تُنفذ أوامر build/browser/Lighthouse أو أي كتابة قاعدة حية أو إرسال بريد أو حجز أو upload خارجي. وفق حالة المتطلبات المقدمة للتدقيق، Resend وTurnstile و`TEST_DATABASE_URL` غير مهيأة؛ لم تُقرأ أو تُطبع أي قيم أسرار.

## حدود الدليل

- اختبار قاعدة البيانات المحلي ينشئ PGlite داخل العملية ويقلد `auth` و`storage` ثم يطبق migrations والاختبارات ([test-db-local.mjs:4–20](../scripts/test-db-local.mjs#L4-L20)). يثبت قواعد SQL/RPC/RLS/triggers ضمن هذا المسار، **ولا** يثبت تزامن اتصالات PostgreSQL مستقلة، أو Supabase Storage وsigned URLs الفعلية، أو `pg_cron`، أو نشر migrations في مشروع Supabase.
- لا يوجد دليل منفذ هنا على رسالة Resend خلال دقيقة، معاينة WhatsApp الحقيقية، حجزين متزامنين، cron إنتاجي، سياسات Storage/Auth الإنتاجية، أو رحلة موبايل بلا كتابة. غياب هذه المتطلبات الحية تأجيل تكاملي، لا ثغرة تلقائية.
- تدقيق المتصفح وLighthouse وملفاته محجوزة للعامل الآخر ولم تُشغّل أو تُقرأ هنا؛ Lighthouse الموبايل الرسمي **NOT RUN** لعدم وجود Lighthouse معتمد/مثبت.

## نتائج الأمن المصدرية

### ضوابط مثبتة محليًا

- **التسعير ومعلمات العميل:** Server Action يمرر أعداد المسافرين والمعرفات فقط إلى `create_booking` ولا يستقبل إجماليًا من المتصفح ([actions.ts:28–39](../lib/booking/actions.ts#L28-L39)). الدالة تقفل صف الموعد ثم تعيد حساب override/offers/pickup/extras/deposit من البيانات الخادمية ([20261024000100_admin_operations.sql:57–127](../supabase/migrations/20261024000100_admin_operations.sql#L57-L127)). اختبار SQL مرّ لسعر محفوظ `subtotal=380`, `discount=38`, `total=342`, `deposit=112.86` ([05_booking_flow.sql:26–32](../supabase/tests/05_booking_flow.sql#L26-L32)).
- **سعة المقاعد:** القفل `FOR UPDATE` والتحديث الشرطي يمنعان تجاوز السعة على نفس صف الموعد ([20261024000100_admin_operations.sql:57–61](../supabase/migrations/20261024000100_admin_operations.sql#L57-L61), [117–127](../supabase/migrations/20261024000100_admin_operations.sql#L117-L127)). اختبر PGlite الامتلاء/الرفض والإلغاء/إعادة الحجز التسلسلية ([06_admin_operations.sql:76–93](../supabase/tests/06_admin_operations.sql#L76-L93))، وليس سباق اتصالين PostgreSQL.
- **انتهاء الحجز:** `expire_booking_holds` يقفل الحجوزات المنتهية ويلغيها، ويعيد trigger المقاعد ([20261024000100_admin_operations.sql:182–219](../supabase/migrations/20261024000100_admin_operations.sql#L182-L219), [306–320](../supabase/migrations/20261024000100_admin_operations.sql#L306-L320)). اختبر PGlite الاستدعاء المباشر وإعادة فتح الموعد ([05_booking_flow.sql:48–54](../supabase/tests/05_booking_flow.sql#L48-L54)).
- **RLS والكتابة الحساسة:** بعد الـmigration النهائي لا يملك `authenticated` insert/update مباشرًا لـ`bookings` و`payments`، مع استثناء `admin_notes` فقط؛ عمليات الحالة/الدفع عبر RPCs ([20261024000100_admin_operations.sql:672–712](../supabase/migrations/20261024000100_admin_operations.sql#L672-L712)). نجح اختبار رفض تعديل السعر/الركاب/الحالة/المقاعد مباشرة ([06_admin_operations.sql:105–117](../supabase/tests/06_admin_operations.sql#L105-L117)).
- **الحالة والدفع:** انتقالات الحالة محصورة وتُقفل booking ([20261024000100_admin_operations.sql:373–400](../supabase/migrations/20261024000100_admin_operations.sql#L373-L400))، والمدفوعات المؤكدة فقط تعيد احتساب `paid_amount` ([20261024000100_admin_operations.sql:221–242](../supabase/migrations/20261024000100_admin_operations.sql#L221-L242)).
- **صلاحيات الإدارة:** هوية الجلسة تطابق المستخدم والدور و`is_active` ([auth.ts:15–36](../lib/admin/auth.ts#L15-L36))، وwrapper المشترك يحرس الدور قبل parsing والكتابة ويحظر demo writes ([action.ts:22–42](../lib/admin/action.ts#L22-L42)). مصفوفة المصدر: staff للحجوزات/الدفعات/الإيصالات/الرحلات/المواعيد/المراجعات؛ owner للمستخدمين والإعدادات والقوالب والكتالوج والعروض والمحتوى والتنقل والاستفسارات والتقارير ([nav.ts:9–19](../lib/admin/nav.ts#L9-L19), [content/actions.ts:57–111](../lib/admin/content/actions.ts#L57-L111)).
- **حصر service role:** factory في module `server-only` ويمنع session persistence/refresh ([server.ts:1–46](../lib/supabase/server.ts#L1-L46))؛ فحوصات Node الـ336 تضمنت حصر المفتاح في modules server-only وعدم وجود `NEXT_PUBLIC` يحمل أسرارًا. هذه أدلة static محلية، لا فحص runtime bundle منشور.
- **الرفع والإيصالات:** bucket الإيصالات private وسياسات القراءة/الرفع للموظف وfull owner فقط ([20261022000800_storage.sql:74–90](../supabase/migrations/20261022000800_storage.sql#L74-L90)). مسار الإيصال يفحص Origin، حد الحجم، ويطلب staff قبل قراءة body ([route.ts:8–21](../app/admin/(panel)/bookings/receipts/route.ts#L8-L21)); التطبيق يفحص الحجم/MIME/signature ويرجع signed URL لـ60 ثانية ([mutations.ts:25–30](../lib/admin/bookings/mutations.ts#L25-L30), [71](../lib/admin/bookings/mutations.ts#L71)). لم يُختبر Supabase Storage حيًا.
- **مدخلات/Turnstile/rate-limit:** Zod يحد المعرفات والأعداد والنصوص والهاتف المصري وUTM allowlist ([core.ts:3–19](../lib/booking/core.ts#L3-L19)). Turnstile يسمح bypass فقط خارج production، ويفشل مغلقًا مع وجود إعداد Supabase لكن مفاتيح Turnstile ناقصة ([turnstile.ts:2–6](../lib/booking/turnstile.ts#L2-L6)); التحقق يتم خادميًا قبل RPC ([actions.ts:20–34](../lib/booking/actions.ts#L20-L34)). حد الهاتف اليومي موجود في SQL ([20261024000100_admin_operations.sql:106–115](../supabase/migrations/20261024000100_admin_operations.sql#L106-L115)) واختبر تسلسليًا ([05_booking_flow.sql:62–65](../supabase/tests/05_booking_flow.sql#L62-L65)).
- **redirect/CSRF/errors:** `safeAdminNext` يرفض origin خارجي و`//` وbackslashes وencoded separators ([safe-next.ts:10–23](../lib/admin/auth-flow/safe-next.ts#L10-L23)). مسار رفع الإيصال فقط هو Route Handler مخصص، وتحقق Origin موثق أعلاه؛ بقية Server Actions تعتمد الضوابط الإطارية ولا يوجد اختبار متصفح CSRF هنا. أخطاء الحجز تعود بمفاتيح عامة ([actions.ts:34](../lib/booking/actions.ts#L34)).
- **الخصوصية/SEO:** صفحات booking بلا canonical/languages وتكون noindex ([metadata.ts:121–146](../lib/seo/metadata.ts#L121-L146))، و`robots` يمنع admin/booking في production ([robots.ts:7–21](../app/robots.ts#L7-L21)). Analytics متوقف افتراضيًا، يتطلب consent، ويقبل allowlist خاليًا من PII ([events.ts:12–74](../lib/analytics/events.ts#L12-L74)); اختبارات PII/noindex/canonical مرّت ([seo-analytics.test.mjs:26–75](../tests/seo-analytics.test.mjs#L26-L75), [151–169](../tests/seo-analytics.test.mjs#L151-L169)).
- **القوالب والبريد:** render للبريد يهّرب HTML ([delivery.ts:10–49](../lib/email/delivery.ts#L10-L49))، وإشعارات الحجز تختار locale والقالب الثنائي اللغة ([actions.ts:66–70](../lib/booking/actions.ts#L66-L70)). لا دليل إرسال فعلي أو زمن تسليم بسبب غياب Resend.

### عيوب/فجوات مؤكدة ذات أولوية

| الأولوية/الشدة | النتيجة، إعادة الإنتاج المقيدة، والأثر | المرجع | أصغر إصلاح مقترح |
| --- | --- | --- | --- |
| P1 — **متوسط** (سلامة دليل الدفع) | `admin_record_payment` يقبل لموظف موثّق `receipt_path` يبدأ فقط بـ`<booking_id>/`، بلا pattern مضبوط ولا تحقق وجود object في bucket. يمكن استدعاء RPC الممنوح لـ`authenticated` مباشرة بموظف، مع مسار ملف مختلق مطابق للبادئة، فتتسجل دفعة تؤشر لإيصال غير موجود. الاختبار الحالي يثبت أن البادئة فقط مقبولة عبر `.../receipt.png` من دون إنشاء object Storage. لم يُنفذ ذلك ضد خدمة حية. | [20261024000100_admin_operations.sql:421–447](../supabase/migrations/20261024000100_admin_operations.sql#L421-L447), [691–692](../supabase/migrations/20261024000100_admin_operations.sql#L691-L692), [06_admin_operations.sql:113–117](../supabase/tests/06_admin_operations.sql#L113-L117). الدالة اللاحقة الصحيحة تفحص bucket والـobject ([20261025000100_admin_payment_receipts.sql:38–50](../supabase/migrations/20261025000100_admin_payment_receipts.sql#L38-L50)). | في `admin_record_payment` افرض pattern UUID/امتداد، وتحقق `storage.objects` داخل `payment-receipts` قبل insert، أو لا تقبل `receipt_path` عند الإنشاء وألزم workflow الرفع ثم `admin_set_payment_receipt`. أضف اختبار رفض object مفقود. |
| P1 — **متوسط** (تجاوز حد الطلبات بالتزامن) | حد الهاتف اليومي `COUNT` ليس محميًا بقفل خاص بالهاتف. الحجز يقفل **موعدًا** فقط؛ طلبات متزامنة لنفس الهاتف على مواعيد مختلفة قد تقرأ كل منها count غير ملتزم به بعد وتجاوز الحد. إعادة إنتاج لاحقة على PostgreSQL disposable: اضبط الحد 1، افتح جلستين وcall `create_booking` في الوقت ذاته لموعدين مختلفين بنفس الهاتف، ثم تحقق أن أكثر من صف التزم. لم ينفذ هذا الاختبار هنا، لكنه خلل سباق واضح في SQL تحت READ COMMITTED؛ PGlite الحالي تسلسلي فلا ينفيه. | [20261024000100_admin_operations.sql:57–61](../supabase/migrations/20261024000100_admin_operations.sql#L57-L61), [106–115](../supabase/migrations/20261024000100_admin_operations.sql#L106-L115), [test-db-local.mjs:4–20](../scripts/test-db-local.mjs#L4-L20). | قبل `COUNT` استخدم `pg_advisory_xact_lock` مشتقًا من الهاتف/يوم القاهرة، أو جدول quota بصف فريد وقفل صفه، ثم اختبار جلستين PostgreSQL مستقلتين. |

**ملاحظة تشغيلية P1 قبل الإطلاق (ليست ثغرة اختراق مثبتة):** جدولة `pg_cron` لا تحدث إلا إذا وجد extension، وتبتلع أخطاء الصلاحية/الجدول ([20261023000100_booking_flow.sql:131–135](../supabase/migrations/20261023000100_booking_flow.sql#L131-L135)). لذلك يمكن أن تنجح migration من دون job فعلي. يلزم check بعد النشر لـ`cron.job` وتنفيذ مراقب/تنبيه أو جعل فشل production ظاهرًا. لا يعالج اختبار PGlite ذلك.

**ملاحظات لا تُصنّف ثغرات مثبتة:** لا يوجد قيد DB يمنع `paid_amount > total` أو يجعل `confirmed` مشروطًا بالحد الأدنى للدفعة؛ لكن الموظف مخول بتسجيل وتصحيح الدفعات وتغيير الحالة، ولم تنص المواصفة على ذلك القيد. قرر سياسة محاسبية ثم أضفها كقاعدة عمل إن لزم. كذلك login source لا يضيف rate limit محليًا ([session-actions.ts:9–18](../lib/admin/session-actions.ts#L9-L18))؛ لا يمكن استنتاج غياب rate limit من Supabase Auth الحي من هذا المصدر، لذا هو حد تحقق لا ثغرة مؤكدة.

## معايير قبول المرحلة 1 (14)

لا يحصل أي معيار على PASS كامل بالاستدلال static فقط. الحالة أدناه تخص هذا التدقيق المحلي فقط؛ تدقيق المتصفح المستقل قد يضيف دليلًا، لكنه خارج هذه الوثيقة.

| # | معيار المواصفة | الحالة | الدليل المحلي والحَد |
| ---: | --- | --- | --- |
| 1 | إيجاد رحلة وإرسال طلب من الموبايل خلال أقل من دقيقتين | **NOT VERIFIED** | لم يُنفذ سيناريو موبايل أو كتابة حجز؛ تدقيق المتصفح محجوز. |
| 2 | ظهور الطلب في الإدارة ووصول بريد للأدمن خلال دقيقة | **PARTIAL** | مسار إنشاء/بريد موجود وخطأ البريد best-effort لا يلغي الحجز ([actions.ts:28–39](../lib/booking/actions.ts#L28-L39), [66–70](../lib/booking/actions.ts#L66-L70))، لكن Resend غير مهيأ ولم يُرسل بريد أو يقس زمنه. |
| 3 | WhatsApp بالتفاصيل وحفظ المصدر `whatsapp` | **PARTIAL** | source محصور ويمر للـRPC، والرابط يُبنى من القالب الخادمي ([actions.ts:33–38](../lib/booking/actions.ts#L33-L38), [53–63](../lib/booking/actions.ts#L53-L63)). لا معاينة WhatsApp حقيقية ولا حجز مكتوب. |
| 4 | لا حجز فوق السعة حتى طلبين لحظيين | **PARTIAL** | قفل صف + update شرطي واختبارات تسلسلية ناجحة؛ لا اختبار جلسات PostgreSQL متزامنة. انظر أيضًا فجوة rate-limit المنفصلة أعلاه. |
| 5 | انتهاء مهلة العربون يلغي ويحّرر المقاعد تلقائيًا | **PARTIAL** | function وPGlite direct pass، لكن `pg_cron`/job الإنتاجي غير متحقق وقد يبتلع إعداد الجدولة الخطأ. |
| 6 | إضافة رحلة بصورها ومواعيدها من الموبايل بلا كود | **NOT VERIFIED** | توجد actions/admin/RLS، لكن لم تُنفذ رحلة موبايل ولا upload أو DB write حقيقية. |
| 7 | كشف الركاب PDF وExcel صحيحان | **PARTIAL** | اختبارات المصدر تمر لتصدير CSV/XLSX، لكن PDF/Excel الفعلي على جهاز/موبايل لم يفحص هنا. |
| 8 | السعر خادمي وتغيير المتصفح بلا أثر | **PARTIAL** | SQL يعيد التسعير، وPGlite يثبت السعر الخادمي المحفوظ؛ لم يُنفذ tampering من متصفح أو خدمة حية. |
| 9 | Lighthouse موبايل 90+ للرئيسية/رحلة | **NOT RUN** | لا Lighthouse مثبت أو معتمد، ولم يُنفذ build/browser. |
| 10 | مشاركة WhatsApp/Facebook تعرض صورة/عنوان/سعر | **NOT VERIFIED** | توجد metadata وOG route مصدرية، لكن لا معاينة منصة خارجية. |
| 11 | RTL/LTR سليم عند 360/768/1440 | **NOT VERIFIED** | لا browser/viewport audit في هذا النطاق. |
| 12 | تبديل اللغة لنفس الصفحة ولا نص معكوس غير ناقص | **PARTIAL** | اجتازت اختبارات الرسائل/الـi18n في `npm test`، لكن لم تفحص جميع الصفحات/الأبعاد بصريًا. |
| 13 | حجز إنجليزي: نموذج/WhatsApp/email/status و`locale=en` | **PARTIAL** | `locale` محصور في schema ويمر للـRPC، وتوجد قوالب/en fallback ([core.ts:4–11](../lib/booking/core.ts#L4-L11), [actions.ts:65–70](../lib/booking/actions.ts#L65-L70))؛ لا حجز فعلي ولا بريد/WhatsApp حقيقي. |
| 14 | سياسات الإلغاء/الخصوصية/الشروط موجودة ومربوطة بالفوتر والنموذج | **FAIL (حالة seed المحلية)** | النموذج يضع الروابط الثلاثة ([BookingForm.tsx:31](../components/site/BookingForm.tsx#L31))، لكن seed الحالي يجعل صفحات policy غير منشورة وروابط `footer_policies` غير مرئية ([owner-controls.test.mjs:85–88](../tests/owner-controls.test.mjs#L85-L88)). هذه فجوة جاهزية محتوى، لا خلل أمني: يجب أن يراجع المالك وينشر الصفحات ويظهر روابط الفوتر ثم يعاد اختبارها بصريًا. |

## حواجز إطلاق غير محلولة والخطوات التالية

1. أصلح P1 لمسار الإيصال المزيف وP1 لذرة حد الطلبات، ثم أضف regression tests.
2. على PostgreSQL/Supabase **قابل للتصرف ومخول فقط**: طبق migrations، شغّل `npm run test:db`، واختبر جلستين متزامنتين للسعة ولـrate-limit، وتحقق من RLS/Storage/signed URL الحقيقيين.
3. فعّل وتحقق تشغيليًا من `pg_cron` job ومن استرداد المقاعد، بدل الاعتماد على migration تبتلع الخطأ.
4. هيئ Resend وTurnstile وتحقق من fail-closed في production، ثم نفذ حجزًا تجريبيًا بلا بيانات حقيقية وقياس بريد الدقيقة وWhatsApp؛ لا تستخدم حساب خدمة أو حجوزات حقيقية بلا تصريح.
5. انشر محتوى السياسات المراجع وأظهر روابط الفوتر، ثم أعد فحص معيار 14.
6. أكمل تدقيق المتصفح المنفصل، معاينات المشاركة، وLighthouse الموبايل قبل أي قرار إطلاق.

**الخلاصة:** نجحت بوابات الجودة المحلية والـSQL المحاكي، لكن عيبا P1 وفجوات تكامل/إثبات رئيسية ومعيار السياسات المحلي الفاشل تمنع ادعاء أن المشروع جاهز للإنتاج.
