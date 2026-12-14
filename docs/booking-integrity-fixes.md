# إصلاحا سلامة الحجز والدفع

هذه الملاحظات تخص الإصلاحين المعتمدين بعد تدقيق STEP 6 فقط. لم تُطبّق migration على Supabase أو أي قاعدة حية، ولم تُنفذ عمليات رفع أو دفع أو حجز حقيقية.

## ما تغيّر

أُضيفت migration أمامية واحدة مرتبة بعد آخر migration قائمة:

`supabase/migrations/20261025000200_booking_integrity.sql`

لم تُعدّل migrations التاريخية القابلة للنشر.

### 1. ربط إيصال الدفعة

أُعيد تعريف `admin_record_payment` مع الحفاظ على الاسم والتوقيع والقيم الافتراضية والمنح الحالية:

- يبقى الاستدعاء مقصورًا على owner/staff النشطين عبر `public.is_staff()`، مع `SECURITY DEFINER` و`search_path` مثبت وفارغ.
- يقفل الحجز أولًا، ثم ينشئ الدفعة؛ بذلك يظل ترتيب الأقفال `booking -> payment` متسقًا مع تصحيح الدفعات وربط إيصال دفعة قائمة.
- يبقى `p_receipt_path = NULL` صالحًا للكاش والتسجيل اليدوي.
- عند وجود إيصال، يجب أن يكون المسار بالصيغة الدقيقة `<booking_id>/<UUIDv4>.(jpg|png|webp|pdf)` وأن يوجد object مطابق داخل bucket الخاص `payment-receipts`، لا في bucket آخر.
- تُرفض المسارات المشوهة أو التابعة لحجز آخر بـ`invalid_receipt_path`، ويُرفض المسار الصحيح بلا object بـ`receipt_object_missing`. الرمزان مترجمان بالفعل في التطبيق، لذلك لم يلزم تعديل UI.
- لا تُحذف objects قديمة، وتظل triggers الحالية مسؤولة عن `paid_amount` و`booking_events` داخل المعاملة نفسها.

### 2. الحد اليومي للهاتف عبر مواعيد مختلفة

أُضيف جدول داخلي `public.booking_phone_daily_limits` بمفتاح فريد `(customer_phone, cairo_day)` وعداد للحجوزات الملتزمة:

- هذا الجدول مبرر كحد تزامن صغير لكل هاتف/يوم بدل قفل عالمي.
- فُعّل عليه RLS بلا أي policy للعميل، وسُحبت كل صلاحيات `public` و`anon` و`authenticated`. لا توجد RPC عامة لقراءته أو تعديله.
- migration تهيئ عدادات حجوزات يوم القاهرة الموجودة وقت التطبيق.
- `_admin_create_booking_internal` ينفذ `INSERT ... ON CONFLICT DO UPDATE` على صف الهاتف/اليوم **قبل** أي قفل لموعد أو حجز.
- المسار العام يطبق القيمة القابلة للتعديل `booking.max_requests_per_phone_per_day`، والافتراضي يبقى `5`.
- الحجز الملغي يظل محسوبًا مثل السلوك السابق، وحدود يوم القاهرة محفوظة، والحجوزات الموجودة تدخل في أول تهيئة للصف عند الحاجة.
- الحجز اليدوي المصرح به يظل متجاوزًا للمنع، لكنه يزيد العداد حتى يبقى معنى العداد مساويًا لعدد كل الحجوزات، كما كان `COUNT` السابق.
- أي خطأ لاحق، مثل موعد مغلق أو نقص مقاعد، يرجع زيادة العداد وتغييرات المقاعد والحجز مع rollback للمعاملة كلها.

في PostgreSQL الافتراضي `READ COMMITTED`، تعارض المفتاح الفريد يقفل صف الهاتف/اليوم، ثم يزيد `ON CONFLICT DO UPDATE` آخر قيمة ملتزمة؛ لذلك لا تعتمد النتيجة على snapshot قديم. في `REPEATABLE READ` أو `SERIALIZABLE` قد يفشل المتنافس بخطأ serialization بدل قبول طلب زائد، وهي نتيجة آمنة تتطلب retry على مستوى المستدعي إن استُخدم هذا العزل. لا يعتمد الإصلاح على advisory lock أو `COUNT` غير محمي.

## الاختبارات المحلية المنفذة

- `node --test tests/booking-integrity.test.mjs` — نجح `5/5`.
- `npm run test:db:local` — طبّق PGlite عدد `15` migrations مع `seed.sql` وشغّل كل اختبارات SQL المرقمة حتى `13_booking_integrity.sql` بنجاح.

تغطي regressions: مسارًا مشوهًا ببادئة صحيحة، إيصال حجز آخر، object مفقودًا، bucket خاطئًا، object صحيحًا موجودًا، إيصالًا اختياريًا NULL، عدم إنشاء دفعة/event أو تغيير `paid_amount` عند الفشل، owner/staff/inactive/anon، حدًا مضبوطًا عبر موعدين، حجزًا ملغيًا وحجزًا تاريخيًا، هواتف مختلفة، rollback لا يستهلك الحصة أو المقاعد، واستمرار التجاوز اليدوي.

PGlite تسلسلي ولا يثبت تزامن اتصالين مستقلين في PostgreSQL. لذلك اختبار التزامن الفعلي **NOT VERIFIED** محليًا، وكذلك Supabase Storage/RLS الحي وتطبيق migration في مشروع Supabase.

## إجراء تحقق متزامن آمن على PostgreSQL قابل للتصرف فقط

لا تنفذ هذا الإجراء على قاعدة الإنتاج أو مشروع Supabase القائم. أنشئ قاعدة PostgreSQL مؤقتة مخولة، طبّق migrations وبيانات اختبار فقط، ثم استخدم رحلتين مفتوحتين مختلفتين لهما نفس الرحلة ونقطة تحرك صالحة.

1. اضبط `booking.max_requests_per_phone_per_day = 1`، واختر رقم اختبار مصريًا لا حجوزات له اليوم، مثل `01599999999`، وسجل معرفي الموعدين في `<departure_a>` و`<departure_b>` ومعرفي الرحلة ونقطة التحرك.
2. في الجلسة A نفذ من دون commit:

```sql
begin;
select public.create_booking(
  '<trip_id>', '<departure_a>', '<pickup_id>',
  1, 0, 0, '{}'::uuid[], 'Concurrency A', '01599999999',
  null, null, 'website', 'ar', '{}'::jsonb
);
-- اترك المعاملة مفتوحة مؤقتًا.
```

3. في الجلسة B، أثناء بقاء A مفتوحة، نفذ:

```sql
begin;
select public.create_booking(
  '<trip_id>', '<departure_b>', '<pickup_id>',
  1, 0, 0, '{}'::uuid[], 'Concurrency B', '01599999999',
  null, null, 'website', 'ar', '{}'::jsonb
);
```

عند `READ COMMITTED` يجب أن تنتظر B صف الهاتف/اليوم. نفذ `commit;` في A؛ بعدها يجب أن تفشل B بـ`rate_limited`، ثم نفذ `rollback;` فيها. تحت عزل أعلى يُقبل بدل ذلك خطأ serialization، ولا يجوز أن تنجح المعاملتان.

4. تحقق من النتيجة:

```sql
select count(*)
from public.bookings
where customer_phone = '01599999999'
  and (created_at at time zone 'Africa/Cairo')::date =
      (now() at time zone 'Africa/Cairo')::date;

select customer_phone, cairo_day, request_count
from public.booking_phone_daily_limits
where customer_phone = '01599999999';
```

المتوقع: حجز ملتزم واحد، `request_count = 1`، زيادة مقاعد موعد A فقط، وعدم وجود حجز أو زيادة مقاعد لموعد B. أتلف قاعدة الاختبار القابلة للتصرف بعد التحقق.

## التطبيق لاحقًا بواسطة المالك

1. خذ النسخة الاحتياطية المعتادة واختبر على مشروع staging/قاعدة قابلة للتصرف أولًا.
2. طبّق `supabase/migrations/20261025000200_booking_integrity.sql` بالترتيب عبر مسار migrations المعتاد.
3. شغّل اختبارات PostgreSQL المعتمدة للمشروع، ثم إجراء الجلستين أعلاه.
4. تحقق من خصوصية `payment-receipts` ومن عدم وجود grants أو policies للعميل على `booking_phone_daily_limits`.
5. راقب أخطاء `rate_limited` وserialization بعد النشر. لا تحذف objects للإيصالات كجزء من هذا التغيير.
