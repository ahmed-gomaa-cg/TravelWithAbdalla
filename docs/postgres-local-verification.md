# تحقق PostgreSQL الأصلي المحلي القابل لإعادة التشغيل

**تاريخ التشغيل الناجح:** 2026-10-29 بتوقيت القاهرة.  
**الخلاصة:** نجح تحقق فعلي متعدد الاتصالات على PostgreSQL `17.11` أصلي داخل instance جديد قابل للتصرف ومربوط بـ`127.0.0.1` فقط. ثبتت حدود الهاتف/يوم القاهرة وقفل آخر مقعد والـrollback وعدم وجود قفل عالمي تحت `READ COMMITTED`. هذا تحقق قاعدة بيانات محلي، وليس اعتماد إطلاق أو اختبار Supabase حي.

## الأدوات ومصدرها

- صفحة Windows الرسمية في PostgreSQL تربط [أرشيفات EDB المحمولة](https://www.postgresql.org/download/windows/)، وصفحة [EDB PostgreSQL binaries](https://www.enterprisedb.com/download-postgresql-binaries) كانت تعرض PostgreSQL `17.11` لويندوز x64 وقت التنفيذ.
- الأرشيف المثبت: `postgresql-17.11-5-windows-x64-binaries.zip` من EDB، حجمه `381531864` بايت.
- SHA-256 المثبت: `80379b2c04d51c30225532e0ae04509899141e9957ed096fe749d7fd9df8f82f`.
- هذا SHA-256 **محسوب من أول تنزيل HTTPS ومثبت كخط أساس سلامة وإعادة إنتاج محلي**. لم تنشر EDB checksum مستقلًا في الصفحة المشار إليها؛ لذلك ليس توقيعًا ولا checksum موثّقًا مستقلًا.
- cache موجود خارج المشروع تحت `%LOCALAPPDATA%\TravelWithAbdalla\postgres-local`. لم يتغير PATH العام أو registry أو Windows services، ولم تُثبت dependency داخل التطبيق.
- سجل المصدر والإصدار وhashes الأدوات موجود في [setup.json](../artifacts/postgres-local-verification/setup.json).

## طريقة العزل والتنفيذ

ينشئ [verify-postgres-local.mjs](../scripts/verify-postgres-local.mjs) في كل تشغيل root جديدًا عبر `mkdtemp` تحت `%TEMP%`، ثم:

1. يشغّل `initdb` بـUTF-8 وlocale `C` داخل datadir مملوك للتشغيل.
2. يضبط `listen_addresses = '127.0.0.1'` ومنفذًا حرًا خاصًا بالتشغيل، مع trust مؤقت على `127.0.0.1/32` فقط داخل قاعدة قابلة للتصرف.
3. يمحو متغيرات libpq الموروثة وكلًا من `TEST_DATABASE_URL` و`DATABASE_URL` و`SUPABASE_DB_URL` من عمليات الأدوات. لا يقرأ `.env` ولا يقبل database URL أو host أو port من سطر الأوامر؛ الخيار الوحيد هو `--pg-bin` لمسار أدوات مطلق.
4. يطبق [bootstrap.sql](../supabase/tests/native/bootstrap.sql)، وهو **STUB metadata اختباري فقط** لأدوار ومخططات وجداول Supabase الدنيا، ثم يطبق 15 migration و`seed.sql`.
5. يشغّل ملفات SQL المرقمة عبر [run-sql-tests.mjs](../scripts/run-sql-tests.mjs) نفسه، مع URL محلي صريح داخل child process فقط.
6. يشغّل اتصالات `psql` مستقلة بأسماء `application_name` فريدة. استدعاء `public.create_booking` يتم بعد `SET LOCAL ROLE service_role` لأن migration تمنح هذه RPC لمسار Server Action فقط؛ لا يُقدّم الاستدعاء كبرهان وصول مباشر من `anon` أو `authenticated`.
7. يثبت الحجب من اتصال مراقب ثالث بواسطة `pg_stat_activity` و`pg_blocking_pids` و`wait_event_type = 'Lock'`، لا بمجرد sleep.
8. يتحقق من marker والمسار المملوكين، وينفذ `pg_ctl stop` بمهلة محدودة، ثم لا يعتبر التوقف مثبتًا إلا إذا أعاد `pg_ctl status` الرمز `3`. لا يوجد `taskkill` أو قتل مبني على PID؛ إذا تعذر إثبات التوقف يحتفظ بالـroot ويكتب FAIL وإرشاد تنظيف يدوي بدل حذف datadir قد تكون قيد الاستخدام.
9. يحدد outcome النهائي بعد cleanup فقط. لا تُكتب `metadata.json` أو `summary.txt` بحالة PASS إلا إذا نجح body وcleanup معًا؛ ويشير `latest-run.json` دائمًا إلى التشغيل الحالي سواء نجح أم فشل.

## النتيجة الفعلية

التشغيل الناجح بعد تصحيح مسارات الفشل `2026-10-29T12-37-08-896Z-34517b` استغرق `16178ms` شاملًا cleanup:

| البند | النتيجة |
| --- | --- |
| الخادم | `PostgreSQL 17.11 on x86_64-windows`، `server_version_num=170011` |
| الشبكة | `listen_addresses=127.0.0.1`، منفذ عشوائي خاص بالتشغيل |
| العزل | `READ COMMITTED` |
| schema | 15 migration بالترتيب + `seed.sql` |
| SQL suites | 12/12 ناجحة، و`377` إشعار assertion من `tap.ok/rows/throws/affected` |
| التزامن | 15 تنفيذًا: 5 حالات × 3 جولات، و`129` assertion في controller |
| `pg_cron` | غير مثبت؛ الجدولة `NOT VERIFIED` |
| التنظيف | ownership مثبت؛ `pg_ctl stop=0` ثم `pg_ctl status=3`؛ datadir حُذفت و`rootRetained=false` |
| outcome | body=PASS وcleanup=PASS، ثم فقط كُتبت PASS metadata/summary وlatest الحالي |

الأدلة: [metadata.json](../artifacts/postgres-local-verification/runs/2026-10-29T12-37-08-896Z-34517b/metadata.json)، [sql-suites.log](../artifacts/postgres-local-verification/runs/2026-10-29T12-37-08-896Z-34517b/sql-suites.log)، [concurrency.json](../artifacts/postgres-local-verification/runs/2026-10-29T12-37-08-896Z-34517b/concurrency.json)، [cleanup.json](../artifacts/postgres-local-verification/runs/2026-10-29T12-37-08-896Z-34517b/cleanup.json)، [outcome.json](../artifacts/postgres-local-verification/runs/2026-10-29T12-37-08-896Z-34517b/outcome.json)، و[summary.txt](../artifacts/postgres-local-verification/runs/2026-10-29T12-37-08-896Z-34517b/summary.txt).

## ما أثبتته سباقات الاتصالين

كل جولة استخدمت backend PID مختلفًا للجلسة A والجلسة B، مع بيانات fictional وأرقام مصرية مخصصة للـfixture داخل القاعدة المؤقتة فقط.

| الحالة | الجولات | دليل الانتظار/الإكمال | النتيجة النهائية |
| --- | ---: | --- | --- |
| هاتف واحد، موعدان، guard غير موجود | 3 | B ظهر `active` و`wait_event=transactionid` ومحجوبًا حصريًا بواسطة PID A خلال `57–60ms` | بعد `COMMIT A` رفضت B بدقة `P0001 / rate_limited`؛ حجز واحد، quota=1، مقعد A=1 وB=0، ولا payment أو event للحجز الفاشل. |
| هاتف واحد، guard موجود قرب الحد | 3 | preload=1 والحد=2؛ B حُجبت بواسطة A خلال `55–56ms` | A رفعت الملتزم إلى 2؛ B رفضت `P0001 / rate_limited`، وبقيت مقاعد preload/A فقط ولا residue لـB. |
| هاتف واحد مع `ROLLBACK A` | 3 | B حُجبت بواسطة A خلال `54–57ms` | بعد rollback نجحت B والتزمت؛ حجز B فقط، quota=1، مقعد A=0 وB=1، ولا تسرب من A. |
| هاتفان وآخر مقعد في الموعد نفسه | 3 | B حُجبت على قفل الموعد بواسطة A خلال `59–166ms` | بعد `COMMIT A` رفضت B بدقة `P0001 / departure_closed` لأن A جعلت الحالة `full`؛ المقاعد=1 فقط، quota B رجعت، ولا booking/payment/event لـB. |
| هاتفان وموعدان مختلفان | 3 | B أكملت والتزمت خلال `33–36ms` بينما A بقيت `idle in transaction` قبل commit | نجح الحجزان والمقعدان والـquota المستقلان؛ لا global serialization زائف. |

اختبارات receipt وRLS الموجودة في `12_admin_payment_receipts.sql` و`13_booking_integrity.sql` نجحت على PostgreSQL الأصلي مع الـSTUB. هذا يثبت عقود SQL والـpolicies تحت أدوار PostgreSQL الاختبارية، ولا يثبت upload أو signed URL أو JWT أو بوابة Supabase الحية.

## أوامر إعادة الإنتاج

من جذر المشروع على Windows:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-postgres-local.ps1
node --test tests/postgres-verifier.test.mjs
node scripts/verify-postgres-local.mjs
```

الأمر الأول يعيد استخدام cache فقط بعد مطابقة manifest وSHA-256 لكل executable وتشغيل `--version`. الاختبار المركز الحالي يشغّل `13/13`، منها سلوك stop غير المثبت وstale PID وownership mismatch والحذف الطبيعي ومصفوفة outcome. الأمر الثالث ينشئ instance وdatadir جديدين في كل مرة ويحفظ run directory جديدًا بدل الكتابة فوق التشغيل السابق.

## تصحيحات المشغّل أثناء التنفيذ

احتُفظ بتشغيلين فاشلين للتشخيص بدل إخفائهما:

- التشغيل الأول كشف أن التقاط pipes من `pg_ctl start` على Windows قد يبقي handles موروثة من postmaster. أُوقف instance ذلك التشغيل يدويًا وقتها بعد فحص marker وdatadir، ثم عُدّل startup إلى `stdio: ignore`.
- التشغيل الثاني شغّل 12/12 SQL suites ثم كشف تصادم تاريخين في fixture التزامن الجديدة. كان هذا خطأ harness، لا خطأ migration؛ cleanup الخاص به نجح بالكامل، ثم فُصلت نطاقات تواريخ الجولات.

كشفت مراجعة failure paths لاحقًا أن fallback مبنيًا على رقم `postmaster.pid` وحده لا يحمي من stale PID وإعادة استخدام الرقم. أُزيل fallback القاتل بالكامل: لا يوجد `taskkill`، ولا حذف بعد stop فاشل أو status غير مثبت، ولا تعديل `state.started` إلا بعد إثبات `pg_ctl status=3`. كما نُقلت كتابة PASS metadata/summary/latest إلى ما بعد cleanup، وأضيف `outcome.json` لكل تشغيل. التشغيل fresh المشار إليه أعلاه هو دليل السلوك المصحح، ولم يُعدّل أي migration تاريخي أو حالي.

## حدود لا تزال قائمة

- لم يحدث اتصال بـSupabase أو أي خدمة حية، ولم تُطبّق migration على مشروع خارجي.
- Supabase Auth/JWT وStorage HTTP/object bytes/signed URLs وبوابة RLS الحية **NOT VERIFIED**؛ bootstrap المحلي metadata SQL STUB فقط، وليس Supabase emulator.
- رفع إيصال حقيقي عبر HTTP غير منفذ؛ إدراج metadata في `storage.objects` ليس upload ولا يثبت وجود bytes.
- `pg_cron` غير مثبت، لذلك جدولة انتهاء الحجوزات والإكمال **NOT VERIFIED** رغم نجاح دوال SQL نفسها.
- `REPEATABLE READ` و`SERIALIZABLE` **NOT RUN**؛ لا يدعي التقرير نتيجة serialization أو retry عليهما.
- Resend وTurnstile وWhatsApp وأي إرسال حجز/بريد حي **NOT RUN**.
- إخفاقات السياسات الثمانية المسجلة في [التحقق المحلي النهائي السابق](final-local-verification.md) ما زالت قيدًا تاريخيًا ولم تُعد أو تُصلح في هذا التكليف: رابطا footer وست صفحات policy غير منشورة عبر اللغتين.
- Lighthouse **NOT RUN**، ولا يوجد اعتماد production-ready أو إطلاق.
