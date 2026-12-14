# حالة مخطط Supabase PROD وخطوات ما بعد التطبيق اليدوي

> **تحديث أحدث — 2026-11-04:** حادثة `ERROR: 42501: permission denied for table job` في النسخة القديمة من [`production-booking-maintenance.sql`](<../supabase-setup/production-booking-maintenance.sql>) محفوظة أدناه كسجل تاريخي؛ كانت عند الحارس `LOCK TABLE cron.job IN SHARE ROW EXCLUSIVE MODE` قبل `cron.schedule`، ولم تنشئ تلك المحاولة job. بعد استبدال الحارس بـ`SERIALIZABLE` وقفل advisory، أظهر فحص المالك للقراءة فقط `visible_target_jobs=0`، ثم أكد «شغّلته وظهرت نتيجة نجاح» وقدّم صورة postflight تعرض `job_id=1` و`job_name=twa-booking-maintenance` و`schedule=0 * * * *` و`active=true` والمطابقات الثلاث كلها `true`. لذلك **إنشاء الجدولة مكتمل وفق مخرجات SQL التي عرضها المشغّل ولا يُعاد تشغيل أي ملف إنشاء**. قدّم المالك لاحقًا لقطة سجل تعرض للـjob `1` الحالة `succeeded`، و`start_time='2026-11-03 20:00:00.142038+00'` و`end_time='2026-11-03 20:00:00.160788+00'`، أي 22:00 بتوقيت القاهرة. اللقطتان مقصوصتان ولا تعرضان origin أو project ref أو هوية قاعدة البيانات، ولم ينفذ الوالد SQL بعيدًا؛ لذا يثبت الدليل سجل تشغيل معروضًا واحدًا فقط، لا إلغاء حجز منتهٍ فعليًا أو إعادة مقاعد أو تنبيه فشل. يظل القرار `NO-GO`.

## الملخص التنفيذي الحالي

هذا الدليل يخص **فقط** مشروع Supabase PROD ذي المرجع `wvcuegumvlwbsxwhzxqz` والأصل `https://wvcuegumvlwbsxwhzxqz.supabase.co`. الصورة الأولى بعد تطبيق المخطط وقبل ربط owner أظهرت:

- `trips_rows=0`
- `profiles_rows=0`
- `bookings_rows=0`
- `payments_rows=0`
- `quota_rows=0`

أكد فحص مستقل للقراءة فقط في 2026-11-03 نحو 15:28 بتوقيت القاهرة أن بوابة PROD ترى الجداول الـ27 المتوقعة، وأن إعدادات Storage الأساسية موجودة، وأن بعض حدود الزائر الحساسة تعمل. لذلك لم تعد حالة المشروع «المخطط غير مطبق». أعاد أحدث فحص Auth العام `200` مع `disable_signup=true`. نحو 18:00 بتوقيت القاهرة أكمل المالك ربط أول owner يدويًا، وأظهرت نتيجة SQL `profile_count=1` و`active_owner_count=1` والقيمتين المنطقيتين `true`. أثبت الوالد بعدها العددين فقط بطلبَي `HEAD` منفصلين أعادا `206` و`Content-Range` بإجمالي `1` لكل منهما، من دون صفوف أو UUID أو بيانات هوية. بعد ذلك أبلغ المالك بنتيجة الاستعلام الأول من postflight بقيم `27/27/27` ثم نتيجة الاستعلام الثاني بقيم `32/32` والحراس الثلاثة `true`؛ هاتان النتيجتان موسومتان **`OWNER-REPORTED`** لعدم توفر لقطة أو تنفيذ SQL مستقل من الوالد. أبلغ أولًا أن استعلام `pg_extension` أعاد `Success. No rows returned`، ثم قدّم لاحقًا صورة تعرض `pg_cron 1.6.4`؛ الدليل الأحدث يتجاوز الغياب التاريخي ولا يثبت هوية المشروع. بعد حادثة النسخة القديمة التي توقفت بـ`42501` قبل `cron.schedule`، أظهر فحص حديث `visible_target_jobs=0`، ثم أكد المالك نجاح تشغيل النسخة المصححة وقدّم صورة postflight تعرض `job_id=1` والاسم والجدول والحالة والمطابقات المتوقعة كلها صحيحة. وقدّم بعدها لقطة سجل تعرض تشغيل job `1` بالحالة `succeeded` من `2026-11-03 20:00:00.142038+00` إلى `2026-11-03 20:00:00.160788+00`. يثبت ذلك إعداد job وسجل تشغيل مجدول معروضًا واحدًا وفق مخرجات المشغّل، لكنه لا يثبت أن ملف الحزمة بالـSHA-256 الموثق نُفذ كاملًا، ولا كل سياسات RLS أو grants، ولا إلغاء حجز منتهٍ أو إعادة مقاعد أو signin/JWT/UI.

**القرار الحالي يظل `NO-GO`.** ربط أول owner وتعطيل signup مكتملان ولا يُعادان، و`pg_cron 1.6.4` ظاهر وفق صورة المالك ولا يُعاد تفعيله. إنشاء job مكتمل وفق صورة postflight التي قدّمها المشغّل، وسجل التشغيل المعروض يثبت نجاح تشغيل مجدول واحد وفق لقطة المالك؛ لا يُعاد تشغيل النسخة القديمة أو المصححة، ولا يلزم فحص غياب الاسم أو bootstrap أو `cron.run_job`. المتابعة الخاصة بالجدولة أصبحت اختبارًا وظيفيًا مفوضًا بحجز خيالي منتهٍ لإثبات انتقال الحالة وإعادة المقاعد، مع التحقق من مسار تنبيه الفشل؛ سجل `succeeded` وحده لا يثبت هذه الآثار. لا يفوض ذلك العامل بتنفيذ SQL بعيد أو استخدام شبكة، ولا يفوض grant/revoke أو تغيير owner أو قراءة Auth admin/users أو إنشاء حساب أو تغيير Auth إضافي أو إعادة تطبيق الحزمة أو نقل بيانات أو نشر التطبيق أو فتحه للعامة.

## هوية PROD والأسرار المحلية

- أكد المالك أن Supabase PROD على خطة `Free`، وتثبت صورة Cloudflare أن Workers على `Free $0` بوصفها `Current plan`. لم تُثبت خطة Cloudflare Images أو حصتها. هذه أدلة مالك/لوحة، وليست قراءة API للفوترة.
- ملف الأسرار الخارجي `E:\ZadLoop\TravelWithAbdalla-prod-secrets.env` موجود الآن. فحص محلي سابق من دون طباعة القيم أثبت أن أصل المشروع ومرجع JWT ودوري `anon` و`service_role` يطابقون PROD وأن المفتاحين مختلفان.
- تبقى `.env.local` في جذر المشروع خاصة بـTEST، ولا تُعدّل أو تُستبدل بمفاتيح PROD في هذه المرحلة.
- لا تُرسل المفاتيح أو البريد أو كلمة المرور أو UUID في المحادثة، ولا توضع في Git أو مستندات التسليم أو نواتج البناء.

## الحزمة المحلية المرجعية — سجل ما قبل التطبيق

- الحزمة: [`production-schema.sql`](<../supabase-setup/production-schema.sql>)
- ملف postflight المستقل المطابق لذيل الحزمة: [`production-postflight.sql`](<../supabase-setup/production-postflight.sql>)
- بيان المصادر: [`production-schema.manifest.json`](<../supabase-setup/production-schema.manifest.json>)
- المولد: [`prepare-production-schema.mjs`](<../scripts/prepare-production-schema.mjs>)

الحزمة تضم 15 migration بالترتيب، وآخرها `20261025000200_booking_integrity.sql`. حجمها `161988` بايت وSHA-256 المرجعي هو:

```text
07b41f3817754cd7bd37520b5f24cae3cb44dabf6704239f5082657ffb26525b
```

SHA-256 المرجعي للـmanifest هو:

```text
a890b86e0b99fd4c7d5fcabda5c407e3d42789b2381e8de3db043bd6f7a45b80
```

هذه القيم تثبت سلامة الملفات المحلية عند التحقق منها، لكنها لا تثبت أن النص نفسه نُفذ كاملًا في SQL Editor؛ لا تتوفر لقطة لكل الاستعلامات أو سجل تنفيذ يحتوي hash.

## الدليل الحي المستقل المتوفر وحدوده

| الفحص للقراءة فقط | النتيجة المثبتة | ما لا تثبته النتيجة |
| --- | --- | --- |
| REST باستخدام `service_role` على قائمة الجداول الـ27 نفسها التي يستخدمها مولد الحزمة، بطلب `select=*&limit=0` | أعاد كل جدول `200`؛ بوابة PostgREST تتعرف إلى الجداول الـ27 في PROD. | لا يثبت أن كل migration طُبقت ببايتاتها، ولا يثبت RLS أو السياسات أو صحة كل عمود/قيد/دالة. |
| REST باستخدام `anon` | أعاد `trips` الحالة `200`. وأعادت `profiles` و`bookings` و`payments` و`inquiries` و`booking_events` و`booking_phone_daily_limits` الحالة `401` مع `SQLSTATE 42501`. | لا يثبت كل سياسات RLS ولا يختبر صفوفًا فعلية؛ صورة ما قبل الربط فقط كانت تعرض فراغ الجداول الخمسة، ولم تُطلب بيانات عملاء. |
| `GET /storage/v1/bucket` باستخدام `service_role` | أعاد `200` وbucketين بالضبط: `public-media` عام و`payment-receipts` خاص، وكلاهما بحد `5242880` بايت. | لم تحدث قراءة objects أو رفع أو حذف، ولم يُختبر public URL أو signed URL للـbucket الخاص. |
| `GET /auth/v1/settings` العام | أعاد الفحص المؤرخ أولًا `200` مع `disable_signup=false`. أعاد أحدث فحص عام قبل هذا التسليم `200` مع `disable_signup=true`، ولذلك الدليل الأحدث يثبت أن التسجيل العام معطّل وقت الفحص. | لم يحدث signup أو signin أو قراءة Auth admin/users أو اختبار JWT. لا يثبت الإعداد هوية المستخدم الذي أبلغ المالك بإنشائه، ولا يمنح دور owner تلقائيًا. |
| `HEAD /rest/v1/profiles?select=id&limit=0` قبل الربط باستخدام `service_role` و`Prefer: count=exact` | أعاد الفحص التاريخي السابق عددًا دقيقًا `0`. | كان هذا خط أساس قبل الربط فقط؛ لم تُقرأ صفوف أو UUIDs أو بريد. |
| نتيجة [`production-first-owner.sql`](<../supabase-setup/production-first-owner.sql>) من المالك | نحو 18:00 بتوقيت القاهرة عرضت `profile_count=1` و`active_owner_count=1` والقيمتين المنطقيتين `true`. | لا تعرض UUID أو بريدًا أو اسمًا، ولا تثبت signin أو JWT أو UI. الملف one-off مكتمل ولا يُعاد. |
| طلبا `HEAD` بعد الربط باستخدام `service_role` و`Prefer: count=exact` | أعاد طلب profile العام وطلب `role=eq.owner&is_active=eq.true` الحالة `206` مع `Content-Range` رقمي وإجمالي `1` لكل منهما. كانت المحاولة الأولى تشترط `200` فقط، ثم صُحح القبول إلى `200/206` لأن `206` طبيعي مع partial count. | لم تُقرأ صفوف أو UUIDs أو بيانات حساب، ولا يثبت العد هوية owner أو وصوله الفعلي. |
| أول استعلامين من [`production-postflight.sql`](<../supabase-setup/production-postflight.sql>) — **`OWNER-REPORTED`** | بعد توجيهه لتشغيل كل `SELECT` منفردًا، أبلغ المالك أولًا «ظهر فعلا» للنتيجة `expected_app_tables=27` و`present_app_tables=27` و`rls_enabled_app_tables=27`، ثم أبلغ «صح ظهر كدة» للنتيجة `expected_app_routine_names=32` و`present_app_routine_names=32` والحراس الثلاثة `true`. | لا توجد لقطة للنتيجتين ولا تنفيذ SQL مستقل من الوالد؛ تثبتان بحسب تقرير المالك metadata العددية فقط، ولا تثبتان صحة كل policy أو تنفيذ الدوال أو grants أو bucket/counts أو cron. |
| `pg_extension` و`cron.job` ونتيجة handoff وسجل التشغيل — **دليل مشغّل مصوّر** | أبلغ المالك أولًا `Success. No rows returned` للامتداد، ثم قدّم صورة تعرض `pg_cron 1.6.4`، وأبلغ تاريخيًا غياب المهمة. توقفت النسخة القديمة بـ`42501` قبل `cron.schedule`. بعد التصحيح عرضت صورة `visible_target_jobs=0`، ثم أكد المالك نجاح التشغيل وقدّم صورة postflight تعرض `job_id=1` و`job_name=twa-booking-maintenance` و`schedule=0 * * * *` و`active=true` والمطابقات الثلاث كلها `true`. لقطة لاحقة تعرض سجل job `1` بالحالة `succeeded` ووقتي البدء والانتهاء المحددين في 2026-11-03. | الصور لا تعرض origin أو project ref أو هوية قاعدة البيانات، والوالد لم ينفذ SQL مستقلًا. يثبت تسلسل المشغّل إنشاء metadata المطابقة وتشغيلًا مجدولًا معروضًا واحدًا، لا تنفيذ دالتي الصيانة على بيانات أعمال فعلية أو إلغاء حجز منتهٍ أو إعادة المقاعد أو تنبيه الفشل. حادثة `42501` تخص النسخة القديمة فقط ولا تبرر rerun أو grants. |
| صورة SQL Editor الأولى من المالك | آخر استعلام قبل الربط نجح وأظهر صفر صفوف في `trips` و`profiles` و`bookings` و`payments` و`booking_phone_daily_limits`. | دليل تاريخي قبل الربط؛ لا تعرض نتائج `27/27` لـRLS أو `32/32` للروتينات ولا grants أو bucket query أو cron، ولا تثبت hash النص المنفذ. |

لم تنفذ الفحوص المستقلة أي كتابة أو signup أو signin أو حجز أو قراءة objects أو رفعها. الكتابتان المبلغ عنهما من المشغّل هما ربط owner اليدوي وإنشاء metadata لمهمة cron؛ لم يشغّل الوالد SQL بعيدًا ولم تُستدعَ دالتا الصيانة يدويًا. لم تُقرأ قائمة مستخدمين أو بيانات صفوف، ولم تُستخدم بيانات اعتماد TEST أو تتغير بيئته.

## أداة التحقق الثابتة للقراءة فقط

الأداة [`verify-production-readonly.mjs`](<../scripts/verify-production-readonly.mjs>) لا تتصل بالشبكة ولا تقرأ أي ملف اعتماد عند تشغيلها بلا معاملات:

```powershell
node scripts/verify-production-readonly.mjs
```

تطبع هذه الحالة `remoteVerification=UNVERIFIED` و`status=NOT_READY` وتخرج بالرمز 0. الفحص الحي لا يبدأ إلا بالمعامل الصريح التالي، ويشغّله المشغّل الرئيسي المخول بعد استقرار التغييرات:

```powershell
node scripts/verify-production-readonly.mjs --check-remote
```

في هذا الوضع فقط تقرأ الأداة الملف الثابت `E:\ZadLoop\TravelWithAbdalla-prod-secrets.env` بعد رفض symlink والملف غير المنتظم والحجم الأكبر من 64 KiB. تقبل المفاتيح الثلاثة المطلوبة فقط، وتتحقق من أصل PROD ومرجع JWT والدور والانتهاء إن وُجد، من دون تحميل `process.env` أو طباعة القيم أو الادعاء بأن توقيع JWT تحقق محليًا.

الفحص الحي محدود إلى 36 طلب `GET` متسلسلًا على الأصل الثابت: 27 قراءة schema بحد `limit=0` عبر `service_role`، و7 probes عبر `anon`، وmetadata للـbucketين وإعدادات Auth العامة. لا توجد طلبات `POST` أو RPC أو Auth admin/users أو Storage objects أو signup/signin، ولا تُقرأ bodies الناجحة لطلبات REST. تُقرأ فقط استجابات JSON المحدودة لإعدادات bucket/Auth، ولا تُطبع payloads أو أسرار أو بيانات مستخدمين. نجاحها يعني `auditComplete=true` و`infrastructureChecksPassed=true` فقط؛ تظل `launchReady=false` و`status=NOT_READY` دائمًا، ولا تستبدل SQL postflight أو فحص cron أو مراجعة RLS الكاملة أو إثبات owner.

## ممنوع إعادة تشغيل الحزمة على PROD الحالي

[`production-schema.sql`](<../supabase-setup/production-schema.sql>) حزمة **fresh-only** تبدأ بحارس لقاعدة جديدة فارغة. بعد ظهور الجداول في PROD لا تُشغّل الحزمة مرة أخرى، ولا تشغّل migrations الـ15 من البداية، ولا تحذف objects لتجاوز الحارس، ولا تستخدم `reset` أو `db push` عشوائيًا.

التنفيذ اليدوي من SQL Editor لا يملأ Supabase CLI migration history تلقائيًا. قبل أي ترقية لاحقة يلزم جرد المخطط الفعلي ومصالحة history بشكل صريح ومراجع، ثم تطبيق migration أمامية جديدة فقط. لا تُنشأ صفوف history يدويًا ولا يُستخدم `migration repair` بلا خطة مستقلة.

## التحقق اليدوي التالي من المخطط — قراءة فقط

يحتوي [`production-postflight.sql`](<../supabase-setup/production-postflight.sql>) خمسة أوامر `SELECT` منفصلة فقط، وهو مطابق حرفيًا لذيل الحزمة المرجعية من العلامة `-- READ-ONLY POSTFLIGHT` حتى النهاية. لا تفتح [`production-schema.sql`](<../supabase-setup/production-schema.sql>) لهذا الفحص، ولا تنسخ `BEGIN` أو migrations أو `COMMIT`، ولا تشغّل الحزمة أو [`production-first-owner.sql`](<../supabase-setup/production-first-owner.sql>) مرة أخرى.

قد يعرض Supabase SQL Editor نتيجة آخر استعلام فقط إذا شُغلت الأوامر الخمسة دفعة واحدة. لذلك يبقى المطلوب تشغيل **كل `SELECT` وحده** والاحتفاظ بنتيجة مستقلة. الحالة الحالية هي:

1. الجداول/RLS — **`OWNER-REPORTED`**: أبلغ المالك `expected_app_tables=27` و`present_app_tables=27` و`rls_enabled_app_tables=27` بعبارة «ظهر فعلا». لا توجد لقطة أو إعادة تنفيذ مستقلة، ولا تعني الأعداد أن كل policy روجعت وظيفيًا.
2. الروتينات والحراس — **`OWNER-REPORTED`**: أبلغ المالك `expected_app_routine_names=32` و`present_app_routine_names=32` وأن `quota_guard_table_present` و`latest_booking_guard_present` و`latest_receipt_guard_present` كلها `true` بعبارة «صح ظهر كدة». لا توجد لقطة أو إعادة تنفيذ مستقلة، ووجود الروتينات لا يثبت وجود جدولة صيانة.
3. grants — **معلق**: يجب ألا تكون النتيجة فارغة، وتُحفظ صفوف `grantee` و`privilege_type` و`grant_count` للمراجعة؛ لا تعني وحدها أن كل policy آمنة فعليًا.
4. bucket settings — **معلق من postflight**: المطلوب bucketان؛ `public-media` بقيمة `public=true` و`payment-receipts` بقيمة `public=false`، وكلاهما `file_size_limit=5242880` مع MIME types المتوقعة. يوجد إثبات REST مستقل تاريخي للbucketين وإعداداتهما الأساسية، لكنه لا يستبدل نتيجة SQL الكاملة المطلوبة هنا.
5. العدادات — **معلق من postflight**: الحالة الحالية المتوقعة، ما لم تكن أُضيفت لاحقًا بيانات أعمال مشروعة ومفوضة، هي `profiles_rows=1` وبقية `trips_rows` و`bookings_rows` و`payments_rows` و`quota_rows` تساوي `0`. سجّل القيم الفعلية ولا تفرض الصفر بالحذف أو التعديل إذا وُجدت بيانات مشروعة.

نتيجتا البندين الأول والثاني تقدمان دليل metadata بحسب تقرير المالك فقط، ولا تفحصان cron ولا JWT أو signin أو UI أو السلوك الفعلي لكل policy مع بيانات موجودة. لم تصل لقطات أو النتائج الكاملة للبنود الثلاثة المتبقية.

## إنشاء cron اليدوي المنفصل — مكتمل وفق دليل المشغّل؛ السجل التاريخي محفوظ

المصدر المحلي يطلب job باسم `twa-booking-maintenance` بالجدول `0 * * * *` وبالأمر الحرفي `select public.expire_booking_holds(); select public.complete_past_bookings();`. migration الأصلية لم تنشئ المهمة لأنها لا تجدول إلا إذا كان `pg_cron` مثبتًا وقت تطبيقها ثم تتجاوز أخطاء الجدولة؛ لا تُعاد migration أو الحزمة لمعالجة ذلك.

التسلسل الموثق حاليًا هو:

1. أبلغ المالك تاريخيًا أن استعلام `pg_extension` أعاد `Success. No rows returned`.
2. قدّم لاحقًا صورة تعرض `pg_cron` بالإصدار `1.6.4`؛ لا يُعاد التفعيل، والصورة لا تعرض project ref.
3. أبلغ أن استعلام `cron.job` في Dashboard نفسه للمهمة المستهدفة أعاد `No rows returned`؛ هذه نتيجة **`OWNER-REPORTED`** بلا تنفيذ SQL مستقل.
4. بعد شرح أن المهمة ستغيّر حالات حجوزات فعلية كل ساعة، وافق المالك بعبارة «اعمل الصح» على تجهيز SQL محمي للتنفيذ اليدوي بواسطة المالك.
5. شغّل المالك النسخة السابقة، فتوقفت قبل `cron.schedule` بالخطأ `ERROR: 42501: permission denied for table job` عند `LOCK TABLE cron.job IN SHARE ROW EXCLUSIVE MODE`. لم تنشئ تلك المحاولة job، ولا تعني أن Supabase أو `pg_cron` معطلان.
6. أزيل حارس table lock غير المتاح محليًا واستُبدل بـtransaction `SERIALIZABLE` وقفل advisory ثابت داخل transaction قبل أول قراءة catalog. النسخة المصححة لا تمنح صلاحيات ولا تغيّر owner ولا تكتب `cron.job` مباشرة. أعاد الوالد فحوصها الستة استقلاليًا فنجحت، ومنها 484 اختبارًا عامًا واختبار PostgreSQL الأصلي لنموذج الصلاحيات والتزامن، وليس scheduler الفعلي.
7. قدّم المالك بعد التصحيح صورة استعلام القراءة فقط تعرض `visible_target_jobs=0`؛ الصورة لا تعرض هوية المشروع، ولا يُعد ذلك تنفيذ SQL مستقلًا من الوالد أو إثبات إنشاء المهمة. سُلّمت تعليمات تشغيل النسخة المصححة كاملة مرة واحدة في query جديدة، ثم أكد المالك «شغّلته وظهرت نتيجة نجاح». ثم قدّم المالك صورة postflight تعرض `job_id=1` و`job_name=twa-booking-maintenance` و`schedule=0 * * * *` و`active=true` والمطابقات الثلاث كلها `true`. قدّم لاحقًا لقطة سجل تعرض للـjob `1` الحالة `succeeded` من `2026-11-03 20:00:00.142038+00` إلى `2026-11-03 20:00:00.160788+00`. تثبت اللقطتان النتائج المعروضة ولا تعرضان origin أو project ref أو هوية قاعدة البيانات؛ لم ينفذ الوالد SQL مستقلاً. لا يُعاد تشغيل أي نسخة من ملف الإنشاء بعد هذا التأكيد؛ المتابعة هي اختبار الأثر الوظيفي والمراقبة فقط، مع بقاء القرار NO-GO.

### سجل one-off للمشغّل — تم ولا يُعاد

الخطوات التالية توثق ما كان معتمدًا قبل نجاح الإنشاء، وليست تعليمات حالية لإعادة التشغيل:

1. رُفضت النسخة القديمة التي تحتوي `LOCK TABLE cron.job` بعد `42501`، ومنع المسار أي grant/revoke أو `SET ROLE` أو تغيير owner أو retry تلقائي.
2. تحقّق المشغّل يدويًا من مشروع PROD ودور `postgres`، ثم عرض فحص القراءة فقط `visible_target_jobs=0` قبل الإنشاء.
3. شُغّلت النسخة المصححة من [`production-booking-maintenance.sql`](<../supabase-setup/production-booking-maintenance.sql>) مرة واحدة في query جديدة، لا migration ولا [`production-schema.sql`](<../supabase-setup/production-schema.sql>) ولا [`production-first-owner.sql`](<../supabase-setup/production-first-owner.sql>).
4. أكد المالك «شغّلته وظهرت نتيجة نجاح»، ثم عرض postflight صفًا واحدًا بالقيم `job_id=1` و`job_name='twa-booking-maintenance'` و`schedule='0 * * * *'` و`active=true`، مع `command_matches_expected=true` و`database_matches_current=true` و`role_matches_current=true`.
5. انتهى مسار الإنشاء، ثم عرضت لقطة المالك تشغيلًا مجدولًا واحدًا ناجحًا. لا تُشغّل النسخة القديمة أو المصححة مرة أخرى، ولا يُعاد فحص غياب الاسم بغرض bootstrap، ولا تُعدّل أو تُعطّل أو تُستبدل المهمة تلقائيًا. أي عطل مستقبلي يُراجع من سجل scheduler ولا يؤدي تلقائيًا إلى إزالة الجدولة؛ وإثبات أثر الصيانة يحتاج سيناريو بيانات خيالية مفوضًا مستقلًا.

الملف يفرض `lock_timeout='5s'` و`statement_timeout='20s'` ويبدأ transaction بمستوى `SERIALIZABLE`، ثم يأخذ `pg_advisory_xact_lock(20261103, 42501)` الثابت غير المحتوي على PII قبل أول قراءة catalog. هذا القفل ينسق نسخ الملف المتعاونة فقط؛ لا يُدّعى أنه يمنع كتابًا خارجيين لا يأخذونه، ولذلك يعتمد fail-closed أمام كتابة `cron.schedule` متزامنة غير متعاونة على رفض `SERIALIZABLE` بـ`40001`. بعد ذلك يتحقق الملف من `pg_cron` و`cron.job` و`cron.schedule(text,text,text)` وحراس آخر migration ودالتي الصيانة وصلاحية التنفيذ. أي صف ظاهر للدور `postgres` بالاسم المستهدف — حتى لو كان inactive أو بأمر/قاعدة/جدول مختلف — يوقف التنفيذ بلا overwrite أو upsert أو unschedule أو update أو delete. لا يوجد table lock أو DML مباشر على `cron.job` ولا grant/revoke أو تغيير owner. التغيير الوحيد المقصود هو نداء واحد إلى `cron.schedule` بثلاث قيم ثابتة، ثم يتحقق الملف من الصف الناتج داخل transaction نفسها؛ أي اختلاف أو job id فارغ يؤدي إلى rollback.

هذه الجدولة لا تشغّل دالتي الصيانة فورًا. أول تشغيل متوقع عند رأس الساعة التالي حسب timezone المضبوط لـ`pg_cron`، بينما cadence ساعي في أي timezone. عند التشغيل الحقيقي تلغي `expire_booking_holds()` الحجوزات المنتهية في `pending` أو `awaiting_payment` وتحرر المقاعد، وتحوّل `complete_past_bookings()` الحجوزات `confirmed` للرحلات الماضية إلى `completed`. هذه انتقالات بيانات أعمال حقيقية، لكنها لا ترسل إيميلًا مباشرة لأنها لا تمر بمسار لوحة الإدارة. لا تغيّر cadence أو الدوال أو الأمر، ولا تستخدم trigger يدويًا مثل `cron.run_job`.

كانت صورة نجاح الإنشاء متاحة نحو 21:44 بتوقيت القاهرة في 2026-11-03. لقطة المالك اللاحقة تعرض تشغيلًا للـjob `1` بالحالة `succeeded`، بدأ عند `2026-11-03 20:00:00.142038+00` وانتهى عند `2026-11-03 20:00:00.160788+00`، أي نحو 22:00 بتوقيت القاهرة. الصورة crop لا تعرض origin أو project ref أو هوية قاعدة البيانات، ولم ينفذ الوالد استعلام `cron.job_run_details` أو يعِد النتيجة استقلاليًا. لذلك يوصف الدليل بدقة بأنه **سجل تشغيل معروض من المالك**، لا قياس مستقل ولا إثبات أن صف حجز منتهي تغيّر أو أن المقاعد أُعيدت.

الاستعلام التاريخي الذي استخدمه المالك كان قراءة الحقول `jobid/status/start_time/end_time` فقط من `cron.job_run_details` للـjob `1`، من دون `return_message`. انتهت الحاجة إلى طلبه كخطوة bootstrap، ولا يوجد مبرر لـpolling أو `cron.run_job` أو استدعاء دالتي الصيانة يدويًا. الاختبار التالي مختلف: سيناريو خيالي مفوض يثبت انتقال حجز منتهٍ وإعادة المقاعد، مع اختبار/مراقبة مسار تنبيه الفشل من دون بيانات عميل حقيقية.

اختبارات PGlite تثبت الحراس والrollback في محاكاة metadata. ويثبت اختبار PostgreSQL 17.11 أصلي محلي منفصل نموذج الصلاحيات (`SELECT` على `cron.job` و`EXECUTE` على managed API بلا `UPDATE`) وفشل القفل القديم بـ`42501` ورفض سباق managed-API غير المتعاون بـ`40001` من دون overwrite. هذا mock أمين لسلوك metadata/upsert والصلاحيات، لكنه ليس إضافة `pg_cron` C الفعلية ولا إثبات Supabase PROD. راجع الوالد لاحقًا [مصدر `pg_cron v1.6.4`](https://github.com/citusdata/pg_cron/blob/v1.6.4/src/job_metadata.c) للقراءة فقط: يلتقط `ScheduleCronJob` دور المستدعي، ثم ينفذ إدراج metadata عبر SPI بصلاحية مالك الامتداد، ويستخدم `ON CONFLICT ... DO UPDATE` للاسم والدور. يدعم ذلك نموذج الصلاحيات وضرورة حارس عدم الاستبدال. أما دليل PROD الحالي فهو صور مخرجات المشغّل لإنشاء المهمة وسجل تشغيل واحد، لا تنفيذًا بعيدًا مستقلًا ولا إثباتًا للأثر الوظيفي الكامل.

## Auth وربط أول owner — مكتمل بالعدادات فقط

أعاد أحدث فحص Auth العام `200` مع `disable_signup=true`، لذلك لا تُعاد محاولة تعطيل signup أو إنشاء مستخدم. نحو 18:00 بتوقيت القاهرة أكمل المالك يدويًا تشغيل [`production-first-owner.sql`](<../supabase-setup/production-first-owner.sql>) على PROD مرة واحدة، وأظهرت النتيجة:

- `profile_count=1`
- `active_owner_count=1`
- `profile_count_is_exactly_one=true`
- `active_owner_count_is_exactly_one=true`

لا تعرض الصورة UUID أو بريدًا أو اسم عرض. تحقق الوالد بعدها بطلبَي `HEAD` منفصلين مع `Prefer: count=exact`: الأول لعدد profiles كله، والثاني بعد مرشحي `role=eq.owner` و`is_active=eq.true`. أعاد كلاهما `206` مع `Content-Range` رقمي وإجمالي `1`، من دون قراءة rows أو UUID أو Auth users. كانت محاولة أولى تفترض أن النجاح يجب أن يكون `200` فرفضت `206`، ثم شُخّص أن `206` استجابة partial طبيعية مع هذا العد وأعيد الفحص بقبول `200/206` فنجح.

الربط **مكتمل ولا يُعاد**. لا تُشغّل [`production-first-owner.sql`](<../supabase-setup/production-first-owner.sql>) مرة ثانية، ولا تُنشئ Auth user آخر، ولا تغيّر signup، ولا تحذف أو تعدّل profile لإعادة bootstrap. احتفظ بالملف كسجل one-off فقط؛ لا يزال ليس migration ولا بديلًا عن [`production-schema.sql`](<../supabase-setup/production-schema.sql>).

حد هذا الدليل مهم: العدادات تثبت وجود profile واحد وowner نشط واحد وقت الاستعلام فقط. لم تُقرأ هوية الحساب، ولم يحدث signin أو اختبار JWT أو UI، ولا يوجد تطبيق PROD منشور لاختبار الإدارة عليه. لا تستخدم بيانات اعتماد PROD على رابط TEST؛ تبقى TEST محمية ومنفصلة وبيانات اعتمادها مرتبطة بها. اختبار signin والدور الفعلي ينتظر نشر تطبيق PROD وتفويض اختبار حي مستقل.

## ما يبقى خارج دليل المخطط

لا يثبت الوضع الحالي جاهزية الإطلاق. اكتمل ربط owner بالعدادات فقط، ووصلت أعداد `27/27/27` و`32/32` والحراس الثلاثة كتقرير مالك بلا لقطة أو تنفيذ مستقل. صورة المالك تعرض `pg_cron 1.6.4`، وحادثة handoff القديمة بـ`42501` محفوظة تاريخيًا؛ إنشاء job اكتمل لاحقًا وفق صورة postflight لـ`job_id=1` ولا يُعاد، ولقطة أحدث تعرض تشغيلًا مجدولًا واحدًا بالحالة `succeeded`. لم يثبت بعد أثر الصيانة على حجز منتهٍ أو إعادة المقاعد أو تنبيه الفشل. ما زال يلزم: نتائج grants وbucket/counts الكاملة، ومراجعة RLS الوظيفية، وsignin/JWT/UI على تطبيق PROD، وsigned URLs للـStorage الخاص، والنسخ الاحتياطي والاستعادة، والمحتوى والسياسات. توجد [مسودة خصوصية ونص تمهيدي](<production-privacy-draft.md>) و[مسودة سياسة الإلغاء](<production-cancellation-policy-draft.md>) غير منشورتين؛ اعتمد المالك الإدارة باسم «عبدالله محمد» ووسائل التواصل وقاعدة العربون (72/24 ساعة)، وتبقى قرارات أخرى معلّقة. الحساب المخصص وGoogle Cloud/Gmail API وOAuth `Testing` والتفويض وself-test المحلي الواحد اكتملت وفق تشغيل المالك، وأبلغ المستخدم أن الرسالة وصلت؛ لا توجد API output IDs أو قياس مستقل للـInbox أو الدقيقة، ولم يُعتمد مزود إنتاجي أو يتغير runtime. بعد إصلاح ملف الاختبار الأصلي وحده في 2026-11-10، نجح `npm test` الشامل لدى الوالد 538/538. كذلك يلزم Turnstile وWorker PROD مستقل والاختبارات الحية والمراجعة النهائية. لا فتح عام ولا نشر ولا تكلفة قبل قرار المالك النهائي.