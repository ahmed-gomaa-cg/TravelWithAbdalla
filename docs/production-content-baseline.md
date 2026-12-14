# تسليم المحتوى الهيكلي للإنتاج — مرة واحدة
الهدف: المشروع `wvcuegumvlwbsxwhzxqz`. تحقّق منه يدويًا في Dashboard؛ وجود مالك واحد لا يثبت هوية المشروع.
بعد مراجعة جميع النصوص أدناه، شغّل الملف كاملًا مرة واحدة في PROD SQL Editor بدور `postgres`: [production-content-baseline.sql](<../supabase-setup/production-content-baseline.sql>). لا يوجد تطبيق أو نشر آلي.
أي رفض أو خطأ يعني التوقف: لا تعدّل الملف أو الحراس، ولا تحذف صفوفًا لتجاوز الرفض، ولا تعاود التشغيل؛ أبلغ المسؤول بالخطأ أولًا.
الحراس داخل معاملة واحدة: وجود الجداول وعلامات مخطط الحجز الحديثة، ومالك نشط واحد بالضبط، وفراغ جداول التنقل والصفحات والأقسام والعناصر؛ المهلات `5s` للقفل و`20s` للتنفيذ.
المضاف فقط: القوالب الناقصة من 12 مفتاحًا، و15 رابط تنقل، و7 صفحات، و9 أقسام، و6 عناصر. القوالب الموجودة، بما فيها تعديلات المالك ومعرّفاتها وأعلامها، لا تتغير؛ `ON CONFLICT (key) DO NOTHING` للقوالب وحدها.
لا رحلات أو وجهات أو أنواع أو نقاط تحرك أو مواعيد أو إضافات أو صور أو وسائط أو أسئلة شائعة أو تدوينات أو عروض أو تقييمات أو إعدادات أو حجوزات أو حسابات. جميع مراجع `media_id` و`og_media_id` تصبح `NULL`.
المنشور: `home` و`groups` و`contact`. غير المنشور: `about` والسياسات الثلاث، بلا أقسام لها. صفحة `contact` بلا أقسام لأن المقدمة مستبعدة. روابط سياسات التذييل مخفية؛ رابط `about` يبقى ظاهرًا كما في المصدر رغم عدم نشر الصفحة.
التحقق بعد COMMIT للقراءة فقط: `message_templates >= 12`، `navigation_items = 15`، `content_pages = 7`، `content_sections = 9`، `content_items = 6`؛ يجب ظهور المفاتيح الـ12 مع `present = true`. المتوقع `demo_rows = 0`؛ الصفوف الجديدة كلها غير تجريبية، لكن أعلام القوالب القديمة محفوظة وقد تجعل عدادها أكبر من صفر؛ أبلغ المسؤول ولا تغيّرها تلقائيًا.
راجع العبارات والوعود التشغيلية بالعربية والإنجليزية قبل التشغيل؛ يمكن تعديل النصوص لاحقًا من لوحة الإدارة. القائمة تشمل العناوين والمتون والعناوين التمهيدية وأزرار الإجراء وSEO وروابط التنقل والقوالب؛ `⏎` يمثل فاصل سطر في القوالب، وأسماء المتغيرات بين الأقواس ليست بيانات عملاء فعلية.
## الصفحات: العنوان وSEO كما سيُدرجان
- `home`: title_ar: الرئيسية؛ title_en: Home؛ seo_title_ar: سافر مع عبدالله | رحلات داخل مصر؛ seo_title_en: Travel with Abdallah | Trips inside Egypt؛ seo_description_ar: رحلات داي يوز ويخوت وباقات إقامة ورحلات معالم داخل مصر.؛ seo_description_en: Day-use trips, yacht trips, resort packages and sightseeing days inside Egypt.
- `about`: title_ar: عن عبدالله؛ title_en: About Abdallah؛ seo_title_ar: عن عبدالله؛ seo_title_en: About Abdallah؛ seo_description_ar: تعرف على قصة سافر مع عبدالله.؛ seo_description_en: Learn the story behind Travel with Abdallah.
- `groups`: title_ar: رحلات جماعية وشركات؛ title_en: Group and corporate trips؛ seo_title_ar: رحلات جماعية وشركات؛ seo_title_en: Group and Corporate Trips؛ seo_description_ar: رحلات للشركات والمدارس والجامعات والعائلات.؛ seo_description_en: Trips for companies, schools, universities and families.
- `contact`: title_ar: تواصل معنا؛ title_en: Contact us؛ seo_title_ar: تواصل معنا؛ seo_title_en: Contact Us؛ seo_description_ar: تواصل معنا عبر واتساب أو التليفون أو نموذج الرسالة.؛ seo_description_en: Reach us on WhatsApp, by phone or with the message form.
- `policy-cancellation`: title_ar: سياسة الإلغاء والاسترجاع؛ title_en: Cancellation and refund policy؛ seo_title_ar: سياسة الإلغاء والاسترجاع؛ seo_title_en: Cancellation and Refund Policy
- `policy-privacy`: title_ar: سياسة الخصوصية؛ title_en: Privacy policy؛ seo_title_ar: سياسة الخصوصية؛ seo_title_en: Privacy Policy
- `policy-terms`: title_ar: الشروط والأحكام؛ title_en: Terms and conditions؛ seo_title_ar: الشروط والأحكام؛ seo_title_en: Terms and Conditions
## الأقسام: جميع النصوص الظاهرة
- `home/hero`: eyebrow_ar: رحلات مصرية، بإيقاعك؛ eyebrow_en: Egypt, at your own pace؛ title_ar: مساحتك الأقرب لاكتشاف مصر؛ title_en: Your invitation to discover Egypt؛ body_ar: رحلات داي يوز ويخوت وباقات إقامة ومعالم، منظمة بهدوء وبأسعار واضحة.؛ body_en: Day-use trips, yacht days, stay packages and sightseeing tours, organised calmly with clear prices.؛ cta_label_ar: تصفح الرحلات؛ cta_label_en: Browse trips
- `home/why-us`: eyebrow_ar: لماذا نحن؛ eyebrow_en: Why us؛ title_ar: لماذا تسافر مع عبدالله؛ title_en: Why travel with Abdallah
- `home/groups-teaser`: title_ar: رحلة لمجموعتك؟؛ title_en: A trip for your group?؛ body_ar: نجهز رحلات للشركات والمدارس والجامعات والعائلات.؛ body_en: We organise trips for companies, schools, universities and families.؛ cta_label_ar: اطلب عرض سعر؛ cta_label_en: Request a quote
- `groups/benefits`: title_ar: الحجز الجماعي؛ title_en: Group booking؛ body_ar: نجهز برنامجًا وسعرًا مناسبين لحجم مجموعتك.؛ body_en: We prepare a programme and a price that fit the size of your group.؛ cta_label_ar: تواصل معنا؛ cta_label_en: Get in touch
- `home/upcoming`: title_ar: قريبًا على الطريق؛ title_en: On the horizon
- `home/types`: title_ar: اختر إيقاع رحلتك؛ title_en: Find your kind of escape
- `home/destinations`: title_ar: بين الرمل والبحر؛ title_en: Between sand and sea
- `home/reviews`: title_ar: أصوات من رحلاتنا؛ title_en: Stories from our travellers
- `home/journal`: title_ar: دفتر الرحلات؛ title_en: The travel journal
## العناصر: العنوان والمتن
- `b4000000-0000-4000-8000-000000000001`: title_ar: أسعار واضحة قبل الحجز؛ title_en: Clear prices before you book؛ body_ar: ترى سعر البالغ والطفل والإضافات قبل إرسال الطلب.؛ body_en: You see the adult, child and add-on prices before you send a request.
- `b4000000-0000-4000-8000-000000000002`: title_ar: اختر مكان التحرك؛ title_en: Choose your pickup point؛ body_ar: نقاط تحرك في القاهرة والجيزة والفيوم حسب الرحلة.؛ body_en: Pickup points in Cairo, Giza and Fayoum, depending on the trip.
- `b4000000-0000-4000-8000-000000000004`: title_ar: بالعربية والإنجليزية؛ title_en: In Arabic and English؛ body_ar: الموقع والحجز والرسائل بلغتك.؛ body_en: The site, the booking and the messages are in your language.
- `b4000000-0000-4000-8000-000000000005`: title_ar: شركات؛ title_en: Companies؛ body_ar: رحلات لفرق العمل والمناسبات.؛ body_en: Trips for teams and company events.
- `b4000000-0000-4000-8000-000000000006`: title_ar: مدارس وجامعات؛ title_en: Schools and universities؛ body_ar: رحلات تعليمية وترفيهية للطلاب.؛ body_en: Educational and fun trips for students.
- `b4000000-0000-4000-8000-000000000007`: title_ar: عائلات؛ title_en: Families؛ body_ar: رحلات مريحة للعائلات الكبيرة.؛ body_en: Comfortable trips for larger families.
## التنقل: الموضع والمسار والنصان؛ روابط السياسات مخفية
- `header`، `/trips`: label_ar: الرحلات؛ label_en: Trips
- `header`، `/offers`: label_ar: العروض؛ label_en: Offers
- `header`، `/groups`: label_ar: رحلات جماعية؛ label_en: Group trips
- `header`، `/blog`: label_ar: دليل السفر؛ label_en: Travel guide
- `header`، `/about`: label_ar: من نحن؛ label_en: About us
- `footer_links`، `/trips`: label_ar: الرحلات؛ label_en: Trips
- `footer_links`، `/offers`: label_ar: العروض؛ label_en: Offers
- `footer_links`، `/groups`: label_ar: رحلات جماعية؛ label_en: Group trips
- `footer_links`، `/blog`: label_ar: دليل السفر؛ label_en: Travel guide
- `footer_links`، `/faq`: label_ar: الأسئلة الشائعة؛ label_en: FAQ
- `footer_links`، `/contact`: label_ar: تواصل معنا؛ label_en: Contact us
- `footer_policies`، `/policies/cancellation`: label_ar: سياسة الإلغاء والاسترجاع؛ label_en: Cancellation and refund policy
- `footer_policies`، `/policies/privacy`: label_ar: سياسة الخصوصية؛ label_en: Privacy policy
- `footer_policies`، `/policies/terms`: label_ar: الشروط والأحكام؛ label_en: Terms and conditions
- `header`، `/destinations`: label_ar: الوجهات؛ label_en: Destinations
## القوالب: هذه النصوص تُضاف للمفاتيح الناقصة فقط؛ النصوص الموجودة لا تُستبدل
- `whatsapp.booking_request`: label_ar: طلب حجز من العميل؛ label_en: Booking request from the customer؛ body_ar: أهلاً، عايز أحجز: ⏎ الرحلة: {trip_name} ⏎ الموعد: {date} ⏎ التحرك من: {pickup} ⏎ العدد: {adults} بالغ + {children} طفل ⏎ الإجمالي: {total} جنيه ⏎ رقم الطلب: {ref}؛ body_en: Hello, I'd like to book: ⏎ Trip: {trip_name} ⏎ Date: {date} ⏎ Pickup: {pickup} ⏎ Guests: {adults} adults + {children} children ⏎ Total: EGP {total} ⏎ Request number: {ref}
- `whatsapp.booking_confirmed`: label_ar: تأكيد الحجز للعميل؛ label_en: Booking confirmation to the customer؛ body_ar: أهلاً {customer_name}، تم تأكيد حجزك في {trip_name} يوم {date}. رقم الحجز: {ref}. نتمنى لك رحلة سعيدة.؛ body_en: Hello {customer_name}, your booking for {trip_name} on {date} is confirmed. Booking number: {ref}. We wish you a great trip.
- `whatsapp.payment_instructions`: label_ar: طريقة دفع العربون؛ label_en: Deposit payment instructions؛ body_ar: أهلاً {customer_name}، الأماكن متاحة في {trip_name} يوم {date}. لتأكيد الحجز برجاء دفع العربون {deposit_amount} جنيه خلال {hold_hours} ساعة. {payment_details} رقم الحجز: {ref}؛ body_en: Hello {customer_name}, seats are available on {trip_name} on {date}. To confirm your booking please pay the EGP {deposit_amount} deposit within {hold_hours} hours. {payment_details} Booking number: {ref}
- `whatsapp.trip_reminder`: label_ar: تذكير قبل الرحلة؛ label_en: Reminder before the trip؛ body_ar: أهلاً {customer_name}، تذكير برحلة {trip_name} يوم {date}. التحرك من {pickup} الساعة {pickup_time}. رقم الحجز: {ref}؛ body_en: Hello {customer_name}, a reminder about {trip_name} on {date}. We leave from {pickup} at {pickup_time}. Booking number: {ref}
- `whatsapp.review_request`: label_ar: طلب تقييم بعد الرحلة؛ label_en: Review request after the trip؛ body_ar: أهلاً {customer_name}، نتمنى أن تكون استمتعت برحلة {trip_name}. يسعدنا أن تشاركنا رأيك.؛ body_en: Hello {customer_name}, we hope you enjoyed {trip_name}. We would love to hear what you thought.
- `email.booking_received_customer`: label_ar: استلام طلب الحجز للعميل؛ label_en: Booking request received by customer؛ body_ar: مرحبًا {customer_name}، استلمنا طلبك {ref} لرحلة {trip_name} يوم {date}. الإجمالي {total} جنيه والعربون المقترح {deposit} جنيه.؛ body_en: Hello {customer_name}, we received request {ref} for {trip_name} on {date}. The total is EGP {total}, with a requested deposit of EGP {deposit}.
- `email.booking_new_admin`: label_ar: حجز جديد للإدارة؛ label_en: New booking for the team؛ body_ar: طلب جديد {ref} للرحلة {trip_name} بتاريخ {date}، من {pickup}. العميل {customer_name}، الهاتف {phone}، البريد {email}. المسافرون: {adults} بالغ و{children} طفل و{free_children} طفل مجاني. الإجمالي {total} جنيه، المصدر {source}.؛ body_en: New request {ref} for {trip_name} on {date}, departing from {pickup}. Customer: {customer_name}; phone: {phone}; email: {email}. Travellers: {adults} adults, {children} children, {free_children} free children. Total: EGP {total}; source: {source}.
- `email.inquiry_new_admin`: label_ar: طلب تواصل جديد للإدارة؛ label_en: New inquiry for the team؛ body_ar: طلب {kind} جديد من {name}، الهاتف {phone}، البريد {email}، الجهة {organization}، العدد {people}، التاريخ {date}. الرسالة: {message}؛ body_en: New {kind} request from {name}; phone: {phone}; email: {email}; organisation: {organization}; group size: {people}; preferred date: {date}. Message: {message}
- `whatsapp.booking_cancelled`: label_ar: إلغاء الحجز للعميل؛ label_en: Booking cancellation to the customer؛ body_ar: أهلاً {customer_name}، تم إلغاء حجز {trip_name} يوم {date}. رقم الحجز: {ref}. لو محتاج مساعدة، كلمنا في أي وقت.؛ body_en: Hello {customer_name}, your booking for {trip_name} on {date} has been cancelled. Booking number: {ref}. If you need any help, please get in touch.
- `email.booking_status_awaiting_payment`: label_ar: بيانات دفع الحجز للعميل؛ label_en: Booking payment details for the customer؛ body_ar: أهلاً {customer_name}، الأماكن متاحة لرحلة {trip_name} يوم {date}. لتأكيد حجزك {ref}، برجاء دفع العربون {deposit_amount} جنيه خلال {hold_hours} ساعة. ⏎ بيانات الدفع: ⏎ {payment_details} ⏎ تابع حجزك: {tracking_url}؛ body_en: Hello {customer_name}, seats are available for {trip_name} on {date}. To confirm booking {ref}, please pay the EGP {deposit_amount} deposit within {hold_hours} hours. ⏎ Payment details: ⏎ {payment_details} ⏎ Track your booking: {tracking_url}
- `email.booking_status_confirmed`: label_ar: تأكيد الحجز للعميل؛ label_en: Booking confirmation for the customer؛ body_ar: أهلاً {customer_name}، تم تأكيد حجزك {ref} لرحلة {trip_name} يوم {date}. التحرك من {pickup} الساعة {pickup_time}. ⏎ تابع حجزك: {tracking_url}؛ body_en: Hello {customer_name}, booking {ref} for {trip_name} on {date} is confirmed. Pickup is from {pickup} at {pickup_time}. ⏎ Track your booking: {tracking_url}
- `email.booking_status_cancelled`: label_ar: إلغاء الحجز للعميل؛ label_en: Booking cancellation for the customer؛ body_ar: أهلاً {customer_name}، تم إلغاء حجزك {ref} لرحلة {trip_name} يوم {date}. لو محتاج مساعدة، كلمنا في أي وقت. ⏎ تابع حالة الحجز: {tracking_url}؛ body_en: Hello {customer_name}, booking {ref} for {trip_name} on {date} has been cancelled. If you need any help, please get in touch. ⏎ View the booking status: {tracking_url}
## المستبعد: 11 صفًا؛ تُستبعد الأقسام والعناصر ذات الكلمات المحظورة أو الآباء خارج النطاق
الكلمات المحظورة: «تجريبي»، «تجريبية»، «التجريبية»، «Sample»، «sample»، «DEMO»؛ الأخيرة حساسة لحالة الأحرف. التوليد يرفض أي نص صادر يتضمنها.
- `content_items/b4000000-0000-4000-8000-000000000003`: عنصر الصفحة الرئيسية «تفاصيل قبل القرار» يتضمن DEMO في المتنين؛ لا يُدرج.
- `content_items/b4000000-0000-4000-8000-000000000008`: العنصر تابع لقسم عن عبدالله المستبعد.
- `content_items/b4000000-0000-4000-8000-000000000009`: العنصر تابع لقسم عن عبدالله المستبعد.
- `content_items/b4000000-0000-4000-8000-000000000010`: العنصر تابع لقسم عن عبدالله المستبعد. ويحتوي كلمات محظورة أيضًا.
- `content_sections/b3000000-0000-4000-8000-000000000004`: قسم عن عبدالله خارج النطاق، بما فيه القصة والقيم والصور.
- `content_sections/b3000000-0000-4000-8000-000000000006`: قسم `contact/intro` يتضمن DEMO في المتنين؛ لا يُدرج.
- `content_sections/b3000000-0000-4000-8000-000000000007`: متن سياسة خارج النطاق ومسودة ذات كلمات محظورة.
- `content_sections/b3000000-0000-4000-8000-000000000008`: متن سياسة خارج النطاق ومسودة ذات كلمات محظورة.
- `content_sections/b3000000-0000-4000-8000-000000000009`: متن سياسة خارج النطاق ومسودة ذات كلمات محظورة.
- `content_sections/b3000000-0000-4000-8000-000000000015`: قسم عن عبدالله خارج النطاق، بما فيه القصة والقيم والصور.
- `content_sections/b3000000-0000-4000-8000-000000000016`: قسم عن عبدالله خارج النطاق، بما فيه القصة والقيم والصور.
