# English texts to review

<!-- Generated file: edit supabase/seed/demo-data.mjs or messages/en.json, then run `npm run seed:generate`. -->

The agent wrote every English text below (natural English, not word for word). The site owner, or someone fluent in English, must review them before launch (spec section 10). Arabic is the source language; the Arabic copy was also written by the agent and should be checked by the owner.

Total English values listed: **840**.

Review flags:

- `language`: check wording, tone and spelling.
- `owner-facts`: the text states facts (inclusions, times, places, durations). Confirm they are true for the real trip; they are demo examples today.
- `legal`: policy wording that needs the owner's real policy and a legal check.
- `tone (customer-facing)`: message sent to customers; confirm it sounds like the company.

Not listed: language names (`العربية`, `English`) are written in their own language on purpose, and brand names are proper nouns. Developer-facing documentation (README, SQL comments) is not site copy.

## UI messages (`messages/en.json`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `messages/en.json` `Metadata.title` | Travel with Abdallah | سافر مع عبدالله | language | [ ] |
| `messages/en.json` `Metadata.description` | The technical foundation for a domestic travel website in Egypt. The public site is being built in stages. | الأساس التقني لموقع رحلات داخلية في مصر. الموقع العام قيد البناء على مراحل. | language | [ ] |
| `messages/en.json` `Brand.name` | Travel with Abdallah | سافر مع عبدالله | language | [ ] |
| `messages/en.json` `Brand.tagline` | Discover with Abdallah | اكتشف مع عبدالله | language | [ ] |
| `messages/en.json` `Common.skipToContent` | Skip to content | انتقل إلى المحتوى | language | [ ] |
| `messages/en.json` `Common.mainNavigation` | Main navigation | التنقل الرئيسي | language | [ ] |
| `messages/en.json` `Common.languageSwitchLabel` | Change the site language | تغيير لغة الموقع | language | [ ] |
| `messages/en.json` `Common.backHome` | Back to the home page | العودة إلى الصفحة الرئيسية | language | [ ] |
| `messages/en.json` `Theme.label` | Appearance | المظهر | language | [ ] |
| `messages/en.json` `Theme.system` | System | حسب إعداد الجهاز | language | [ ] |
| `messages/en.json` `Theme.light` | Light | فاتح | language | [ ] |
| `messages/en.json` `Theme.dark` | Dark | داكن | language | [ ] |
| `messages/en.json` `Landing.eyebrow` | Step 1 of 6 · Foundation | الخطوة 1 من 6 · التأسيس | language | [ ] |
| `messages/en.json` `Landing.title` | The site foundation is ready for review | أساس الموقع جاهز للمراجعة | language | [ ] |
| `messages/en.json` `Landing.lede` | This is not the public website. It is a simple status page that confirms the project, both languages and the base design are working. Trips, booking and the admin dashboard come in the next steps. | هذه ليست صفحة الموقع العام. هي صفحة حالة بسيطة تؤكد أن المشروع واللغتين والتصميم الأساسي تعمل. الرحلات والحجز ولوحة التحكم تأتي في الخطوات التالية. | language | [ ] |
| `messages/en.json` `Landing.doneHeading` | Done in this step | تم في هذه الخطوة | language | [ ] |
| `messages/en.json` `Landing.done.project` | Project setup: Next.js, TypeScript and Tailwind | إعداد المشروع: Next.js وTypeScript وTailwind | language | [ ] |
| `messages/en.json` `Landing.done.i18n` | Arabic at the root and English under /en, with page direction (RTL / LTR) and a language switch | العربية على الجذر والإنجليزية على /en مع اتجاه الصفحة (RTL / LTR) وتبديل اللغة | language | [ ] |
| `messages/en.json` `Landing.done.database` | SQL files for the database, access rules, storage and demo data, ready to apply to Supabase and not yet applied to a live database | ملفات SQL لقاعدة البيانات والصلاحيات والتخزين والبيانات التجريبية، جاهزة للتطبيق على Supabase ولم تُطبَّق بعد على قاعدة حقيقية | language | [ ] |
| `messages/en.json` `Landing.done.content` | A structure for content and settings the site owner can edit; the editing screens themselves arrive with the admin dashboard later | هيكل المحتوى والإعدادات القابلة للتعديل من صاحب الموقع، وشاشات التعديل نفسها تأتي في لوحة التحكم لاحقًا | language | [ ] |
| `messages/en.json` `Landing.nextHeading` | Coming next | الخطوات القادمة | language | [ ] |
| `messages/en.json` `Landing.next.site` | Step 2: public website pages | الخطوة 2: صفحات الموقع العام | language | [ ] |
| `messages/en.json` `Landing.next.booking` | Step 3: booking flow | الخطوة 3: رحلة الحجز | language | [ ] |
| `messages/en.json` `Landing.next.admin` | Step 4: admin dashboard | الخطوة 4: لوحة التحكم | language | [ ] |
| `messages/en.json` `Landing.next.seo` | Step 5: SEO and analytics | الخطوة 5: تحسين محركات البحث والتحليلات | language | [ ] |
| `messages/en.json` `Landing.ownerNote` | Everyday content such as texts, contact details, the deposit percentage, seat-hold time and WhatsApp templates will be managed from the admin dashboard, not in code. | المحتوى المعتاد مثل النصوص وبيانات التواصل ونسبة العربون ومدة حجز الأماكن وقوالب الواتساب سيُدار من لوحة التحكم، وليس من الكود. | language | [ ] |
| `messages/en.json` `Landing.demoNote` | The demo data in the SQL files is illustrative and for review only. It does not describe real trips or prices. | البيانات التجريبية في ملفات SQL أمثلة توضيحية للمراجعة فقط وليست رحلات أو أسعارًا فعلية. | language | [ ] |
| `messages/en.json` `NotFound.title` | Page not found | الصفحة غير موجودة | language | [ ] |
| `messages/en.json` `NotFound.body` | The link you opened is not available right now. The page may not have been built yet. | الرابط الذي فتحته غير متاح حاليًا. قد تكون الصفحة لم تُبنَ بعد. | language | [ ] |
| `messages/en.json` `Error.title` | Something went wrong | حدث خطأ غير متوقع | language | [ ] |
| `messages/en.json` `Error.body` | This page could not be displayed. Please try again. | تعذّر عرض هذه الصفحة. حاول مرة أخرى. | language | [ ] |
| `messages/en.json` `Error.retry` | Try again | إعادة المحاولة | language | [ ] |
| `messages/en.json` `Site.demo` | Demo preview · Sample prices, dates and seats; illustrative images. Booking is not connected yet. | معاينة تجريبية · الأسعار والمواعيد والسعات أمثلة، والصور توضيحية. الحجز غير متصل بعد. | language | [ ] |
| `messages/en.json` `Site.unavailable` | Content is temporarily unavailable. Please try later; sample data is never substituted for live content. | المحتوى غير متاح مؤقتًا. حاول لاحقًا؛ لا نعرض بيانات تجريبية بدل البيانات الحقيقية. | language | [ ] |
| `messages/en.json` `Site.trips` | Your next journey starts here | رحلتك القادمة تبدأ هنا | language | [ ] |
| `messages/en.json` `Site.upcoming` | On the horizon | قريبًا على الطريق | language | [ ] |
| `messages/en.json` `Site.types` | Find your kind of escape | اختر إيقاع رحلتك | language | [ ] |
| `messages/en.json` `Site.destinations` | Between sand and sea | بين الرمل والبحر | language | [ ] |
| `messages/en.json` `Site.destination` | Destination | الوجهة | language | [ ] |
| `messages/en.json` `Site.type` | Trip style | نوع الرحلة | language | [ ] |
| `messages/en.json` `Site.pickup` | Pickup point | مكان التحرك | language | [ ] |
| `messages/en.json` `Site.date` | Departure date | موعد الرحلة | language | [ ] |
| `messages/en.json` `Site.all` | All | الكل | language | [ ] |
| `messages/en.json` `Site.search` | Find a trip | ابحث عن رحلتك | language | [ ] |
| `messages/en.json` `Site.price` | Maximum adult price | أقصى سعر للبالغ | language | [ ] |
| `messages/en.json` `Site.duration` | Duration in days | المدة بالأيام | language | [ ] |
| `messages/en.json` `Site.sort` | Sort trips | ترتيب الرحلات | language | [ ] |
| `messages/en.json` `Site.nearest` | Next departure | الأقرب موعدًا | language | [ ] |
| `messages/en.json` `Site.priceAsc` | Price: low to high | السعر: الأقل أولًا | language | [ ] |
| `messages/en.json` `Site.priceDesc` | Price: high to low | السعر: الأعلى أولًا | language | [ ] |
| `messages/en.json` `Site.popularity` | Most booked — unavailable without a verified public metric | الأكثر حجزًا — غير متاح دون إحصاء عام موثوق | language | [ ] |
| `messages/en.json` `Site.clear` | Clear filters | مسح الفلاتر | language | [ ] |
| `messages/en.json` `Site.empty` | Nothing here just yet. Try different options or check back soon. | لا توجد نتائج هنا الآن. جرّب اختيارات أخرى أو عد لاحقًا. | language | [ ] |
| `messages/en.json` `Site.details` | Explore this trip | اكتشف الرحلة | language | [ ] |
| `messages/en.json` `Site.from` | Adult price for the shown departure | سعر البالغ للموعد المعروض | language | [ ] |
| `messages/en.json` `Site.noDates` | No published upcoming departures | لا توجد مواعيد قادمة منشورة | language | [ ] |
| `messages/en.json` `Site.seats` | Seats remaining | أماكن متبقية | language | [ ] |
| `messages/en.json` `Site.adult` | Adult | البالغ | language | [ ] |
| `messages/en.json` `Site.adults` | Adults | البالغون | language | [ ] |
| `messages/en.json` `Site.child` | Child | الطفل | language | [ ] |
| `messages/en.json` `Site.currency` | EGP | جنيه | language | [ ] |
| `messages/en.json` `Site.program` | The shape of your day | تفاصيل تصنع يومك | language | [ ] |
| `messages/en.json` `Site.includes` | Included | يشمل السعر | language | [ ] |
| `messages/en.json` `Site.excludes` | Not included | لا يشمل | language | [ ] |
| `messages/en.json` `Site.bring` | What to bring | ماذا تحضر معك | language | [ ] |
| `messages/en.json` `Site.extras` | Optional extras | إضافات اختيارية | language | [ ] |
| `messages/en.json` `Site.perPerson` | Per person | للشخص | language | [ ] |
| `messages/en.json` `Site.perGroup` | Per group | للمجموعة | language | [ ] |
| `messages/en.json` `Site.cancellation` | Cancellation and refunds | الإلغاء والاسترجاع | language | [ ] |
| `messages/en.json` `Site.reviews` | Stories from our travellers | أصوات من رحلاتنا | language | [ ] |
| `messages/en.json` `Site.noReviews` | No genuine, approved reviews have been published yet. This space is reserved for people who have travelled with us. | لم تُنشر تقييمات حقيقية معتمدة بعد. نترك هذه المساحة لآراء أصحاب التجربة. | language | [ ] |
| `messages/en.json` `Site.related` | A little more inspiration | قد تعجبك أيضًا | language | [ ] |
| `messages/en.json` `Site.departures` | Choose your departure | اختر موعدك | language | [ ] |
| `messages/en.json` `Site.previewBooking` | Preview your trip selection | معاينة اختيار الرحلة | language | [ ] |
| `messages/en.json` `Site.bookingNote` | This is an estimate; the final price is recalculated when you send your request. | التقدير إرشادي؛ يُعاد احتساب السعر النهائي عند إرسال الطلب. | language | [ ] |
| `messages/en.json` `Site.close` | Close | إغلاق | language | [ ] |
| `messages/en.json` `Site.gallery` | Photo gallery | معرض الصور | language | [ ] |
| `messages/en.json` `Site.imageFallback` | Image currently unavailable | الصورة غير متاحة حاليًا | language | [ ] |
| `messages/en.json` `Site.missingPhoto` | Original photography to be supplied before launch | مساحة للصورة الأصلية قبل الإطلاق | language | [ ] |
| `messages/en.json` `Site.illustrative` | Illustrative images, not photographs of the listed trip or destination. | صور توضيحية، وليست توثيقًا للرحلة أو الوجهة المعروضة. | language | [ ] |
| `messages/en.json` `Site.expand` | Enlarge photo | تكبير الصورة | language | [ ] |
| `messages/en.json` `Site.previousImage` | Previous image | الصورة السابقة | language | [ ] |
| `messages/en.json` `Site.nextImage` | Next image | الصورة التالية | language | [ ] |
| `messages/en.json` `Site.imageCount` | Image | الصورة | language | [ ] |
| `messages/en.json` `Site.of` | of | من | language | [ ] |
| `messages/en.json` `Site.thumbnailImage` | View image | عرض الصورة | language | [ ] |
| `messages/en.json` `Site.bestTime` | When to go | أفضل وقت للزيارة | language | [ ] |
| `messages/en.json` `Site.blog` | The travel journal | دفتر الرحلات | language | [ ] |
| `messages/en.json` `Site.read` | Read the story | اقرأ الحكاية | language | [ ] |
| `messages/en.json` `Site.offers` | A timely escape | فرص لرحلة أجمل | language | [ ] |
| `messages/en.json` `Site.offerUntil` | Available until | متاح حتى | language | [ ] |
| `messages/en.json` `Site.discount` | Off | خصم | language | [ ] |
| `messages/en.json` `Site.about` | About Abdallah | عن عبدالله | language | [ ] |
| `messages/en.json` `Site.portrait` | Abdallah’s own portrait will be added before launch; we do not use someone else’s photograph. | صورة عبدالله الأصلية ستضاف هنا قبل الإطلاق؛ لا نستخدم صورة لشخص آخر. | language | [ ] |
| `messages/en.json` `Site.groups` | Better moments, together | لحظات أجمل معًا | language | [ ] |
| `messages/en.json` `Site.contact` | Let’s plan a different kind of day | خلّينا نخطط ليوم مختلف | language | [ ] |
| `messages/en.json` `Site.channelsPending` | Official contact details are not available yet. You can send a request using the form below. | بيانات التواصل الرسمية لم تُضف بعد. يمكنك إرسال طلب عبر النموذج أدناه. | language | [ ] |
| `messages/en.json` `Site.faq` | Before you pack | قبل أن تجهّز حقيبتك | language | [ ] |
| `messages/en.json` `Site.category` | Category | التصنيف | language | [ ] |
| `messages/en.json` `Site.faqSearch` | Search questions | ابحث في الأسئلة | language | [ ] |
| `messages/en.json` `Site.policies` | Policies | السياسات | language | [ ] |
| `messages/en.json` `Site.unpublished` | This policy has not been approved or published. No enforceable terms are displayed here. The owner will add the approved policy before booking opens. | هذه السياسة لم تُعتمد أو تُنشر بعد. لا توجد شروط نافذة معروضة هنا. يضيف المالك النص المعتمد قبل تشغيل الحجز. | language | [ ] |
| `messages/en.json` `Site.privateYacht` | A private day on the water | مساحة بحرية لمجموعتك | language | [ ] |
| `messages/en.json` `Site.quote` | Request a quote | اطلب عرض سعر | language | [ ] |
| `messages/en.json` `Site.formTitle` | Tell us what you have in mind | احكِ لنا عن خطتك | language | [ ] |
| `messages/en.json` `Site.formNote` | Your request will be sent to our team for follow-up; submitting it does not confirm a booking. | سيصل طلبك إلى فريقنا للمتابعة؛ إرسال الطلب لا يؤكد حجزًا. | language | [ ] |
| `messages/en.json` `Site.formDemoNote` | DEMO preview: this request will not be sent or saved until the service is connected. | وضع المعاينة: لن يُرسل الطلب أو يُحفظ حتى يتصل الموقع بالخدمة. | language | [ ] |
| `messages/en.json` `Site.name` | Name | الاسم | language | [ ] |
| `messages/en.json` `Site.phone` | Egyptian mobile number | رقم موبايل مصري | language | [ ] |
| `messages/en.json` `Site.organization` | Group or organisation (optional) | اسم المجموعة أو المؤسسة (اختياري) | language | [ ] |
| `messages/en.json` `Site.people` | Group size | عدد الأفراد | language | [ ] |
| `messages/en.json` `Site.preferredDate` | Preferred date (optional) | التاريخ المناسب (اختياري) | language | [ ] |
| `messages/en.json` `Site.message` | Your message | رسالتك | language | [ ] |
| `messages/en.json` `Site.submit` | Send request | إرسال الطلب | language | [ ] |
| `messages/en.json` `Site.formInvalid` | Check your name, message and Egyptian mobile number (11 digits starting 010, 011, 012 or 015), and the group size where required. | راجع الاسم والرسالة ورقم الموبايل المصري (11 رقمًا يبدأ بـ 010 أو 011 أو 012 أو 015)، وعدد الأفراد إن طُلب. | language | [ ] |
| `messages/en.json` `Site.formPreview` | Your request has been recorded for follow-up. | تم تسجيل طلبك وسنتابع معك. | language | [ ] |
| `messages/en.json` `Site.bookingStatus` | Booking status | حالة الحجز | language | [ ] |
| `messages/en.json` `Site.statusNote` | Enter your booking reference and the mobile number used for the request to view its status. | أدخل رقم الحجز ورقم الموبايل المستخدم عند الطلب لعرض الحالة. | language | [ ] |
| `messages/en.json` `Site.whatsapp` | Contact on WhatsApp | تواصل عبر واتساب | language | [ ] |
| `messages/en.json` `Site.whatsappNote` | This is a WhatsApp preview only. The contact number is not configured, and no message or booking request is sent. | هذه معاينة واتساب فقط. رقم التواصل غير مُعدّ ولا يتم إرسال أي رسالة أو طلب حجز. | language | [ ] |
| `messages/en.json` `Site.menu` | Menu | القائمة | language | [ ] |
| `messages/en.json` `Site.trackBooking` | Track your booking | متابعة حجزك | language | [ ] |
| `messages/en.json` `Site.moreLinks` | More | المزيد | language | [ ] |
| `messages/en.json` `Site.book` | Book now | احجز الآن | language | [ ] |
| `messages/en.json` `Site.quickLinks` | A little further | على مهل، اكتشف المزيد | language | [ ] |
| `messages/en.json` `Site.footerAbout` | Journeys within Egypt, with details worth slowing down for. Explore the possibilities and plan your next escape. | رحلات داخل مصر، وتفاصيل تستحق أن تعيشها. اكتشف الخيارات وخطط ليومك القادم. | language | [ ] |
| `messages/en.json` `Site.footerNote` | Journeys around Egypt · Contact us to plan your trip | رحلات داخل مصر · تواصل معنا لترتيب رحلتك | language | [ ] |
| `messages/en.json` `Site.developerCreditNav` | Developer profiles | ملفات المطوّر | language | [ ] |
| `messages/en.json` `Site.developerCreditPrefix` | Developed by | تطوير | language | [ ] |
| `messages/en.json` `Site.developerCreditName` | Eng. Ahmed Gomaa | Eng. Ahmed Gomaa | language | [ ] |
| `messages/en.json` `Site.developerCreditFacebook` | Facebook | Facebook | language | [ ] |
| `messages/en.json` `Site.developerCreditFacebookUrl` | https://www.facebook.com/eng2612 | https://www.facebook.com/eng2612 | language | [ ] |
| `messages/en.json` `Site.developerCreditLinkedIn` | LinkedIn | LinkedIn | language | [ ] |
| `messages/en.json` `Site.developerCreditLinkedInUrl` | https://www.linkedin.com/in/ahmed-gomaa95/ | https://www.linkedin.com/in/ahmed-gomaa95/ | language | [ ] |
| `messages/en.json` `Site.childFree` | Below this age: free (years) | أقل من هذا العمر دون رسوم (سنوات) | language | [ ] |
| `messages/en.json` `Site.day` | Day | اليوم | language | [ ] |
| `messages/en.json` `Site.localPickup` | Local meeting as described in the trip details; no transport pickup points are published. | التجمع المحلي حسب تفاصيل الرحلة؛ لا توجد نقاط مواصلات منشورة. | language | [ ] |
| `messages/en.json` `Site.backTrips` | All trips | كل الرحلات | language | [ ] |
| `messages/en.json` `Site.values` | What matters on every journey | ما نضعه في كل رحلة | language | [ ] |
| `messages/en.json` `Site.policiesCancellation` | Cancellation and refund policy | سياسة الإلغاء والاسترجاع | language | [ ] |
| `messages/en.json` `Site.policiesPrivacy` | Privacy policy | سياسة الخصوصية | language | [ ] |
| `messages/en.json` `Site.policiesTerms` | Terms and conditions | الشروط والأحكام | language | [ ] |
| `messages/en.json` `Site.bookingHeading` | Request a booking | اطلب حجزك | language | [ ] |
| `messages/en.json` `Site.estimateNote` | A preliminary estimate only; the server recalculates and confirms the final amount. | تقدير مبدئي فقط، يؤكد الخادم السعر النهائي قبل تسجيل الطلب. | language | [ ] |
| `messages/en.json` `Site.estimateTotal` | Estimated total | الإجمالي التقديري | language | [ ] |
| `messages/en.json` `Site.estimateServerNote` | The server recalculates the final amount and checks availability when you send the request. | يعيد الخادم حساب السعر النهائي ويتحقق من الأماكن عند إرسال الطلب. | language | [ ] |
| `messages/en.json` `Site.estimateDemoNote` | DEMO preview: this is a local estimate only; booking is not connected and the request cannot be saved. | وضع المعاينة: هذا تقدير محلي فقط؛ خدمة الحجز غير متصلة ولا يمكن حفظ الطلب. | language | [ ] |
| `messages/en.json` `Site.lastSeats` | Only | آخر | language | [ ] |
| `messages/en.json` `Site.full` | Full or closed | مكتمل أو مغلق | language | [ ] |
| `messages/en.json` `Site.freeChildren` | Free children | أطفال دون رسوم | language | [ ] |
| `messages/en.json` `Site.emailOptional` | Email (optional) | البريد الإلكتروني (اختياري) | language | [ ] |
| `messages/en.json` `Site.notes` | Notes (optional) | ملاحظات (اختياري) | language | [ ] |
| `messages/en.json` `Site.sendBooking` | Send booking request | إرسال طلب الحجز | language | [ ] |
| `messages/en.json` `Site.bookWhatsApp` | Record request and continue on WhatsApp | سجّل الطلب وتابع عبر واتساب | language | [ ] |
| `messages/en.json` `Site.sending` | Sending… | جارٍ الإرسال… | language | [ ] |
| `messages/en.json` `Site.bookingReceived` | Your request was recorded as | تم تسجيل الطلب برقم | language | [ ] |
| `messages/en.json` `Site.statusLink` | Track booking status | متابعة حالة الطلب | language | [ ] |
| `messages/en.json` `Site.openWhatsApp` | Open the prepared WhatsApp message | فتح رسالة واتساب الجاهزة | language | [ ] |
| `messages/en.json` `Site.service_not_connected` | The booking service is not connected yet. No information was sent or saved. | خدمة الحجز غير متصلة بعد. لم يتم إرسال أو حفظ أي بيانات. | language | [ ] |
| `messages/en.json` `Site.service_not_configured` | The booking service is not fully configured. Please try again later. | خدمة الحجز غير مكتملة الإعداد. حاول لاحقًا. | language | [ ] |
| `messages/en.json` `Site.turnstile_failed` | Security verification failed. Please try again. | تعذر التحقق الأمني. حاول مرة أخرى. | language | [ ] |
| `messages/en.json` `Site.not_enough_seats` | There are not enough seats for the selected party. | الأماكن المتاحة لا تكفي للعدد المحدد. | language | [ ] |
| `messages/en.json` `Site.rate_limited` | This phone number has reached today's request limit. Please try tomorrow. | وصلنا الحد اليومي للطلبات من هذا الرقم. حاول غدًا. | language | [ ] |
| `messages/en.json` `Site.departure_closed` | This departure is no longer available. | هذا الموعد لم يعد متاحًا. | language | [ ] |
| `messages/en.json` `Site.invalid_pickup` | Choose a pickup point offered for this trip. | اختر نقطة تحرك متاحة لهذه الرحلة. | language | [ ] |
| `messages/en.json` `Site.invalid_extra` | An extra is no longer available. Refresh and try again. | إحدى الإضافات لم تعد متاحة. حدّث الصفحة وحاول مرة أخرى. | language | [ ] |
| `messages/en.json` `Site.invalid_phone` | Enter a valid Egyptian mobile number. | أدخل رقم موبايل مصري صحيحًا. | language | [ ] |
| `messages/en.json` `Site.phoneInvalid` | Use an 11-digit mobile starting with 010, 011, 012 or 015. | يجب أن يبدأ رقم الموبايل بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقمًا. | language | [ ] |
| `messages/en.json` `Site.travellersRequired` | Enter at least one traveller. | أدخل عدد مسافرين واحدًا على الأقل. | language | [ ] |
| `messages/en.json` `Site.invalid_request` | Check the required details and try again. | راجع البيانات المطلوبة وحاول مرة أخرى. | language | [ ] |
| `messages/en.json` `Site.booking_unavailable` | We could not record your request. Please try again later. | تعذر تسجيل الطلب الآن. حاول مرة أخرى لاحقًا. | language | [ ] |
| `messages/en.json` `Site.inquirySuccess` | Your message has been recorded for follow-up. | تم تسجيل رسالتك وسنتابعها. | language | [ ] |
| `messages/en.json` `Site.lookupTitle` | Find your booking | ابحث عن حجزك | language | [ ] |
| `messages/en.json` `Site.reference` | Booking reference | رقم الحجز | language | [ ] |
| `messages/en.json` `Site.lookupSubmit` | View booking status | عرض حالة الحجز | language | [ ] |
| `messages/en.json` `Site.bookingNotFound` | We could not find a booking with those details. Check the reference and phone number. | لم نتمكن من العثور على الحجز بهذه البيانات. راجع الرقم والهاتف وحاول مرة أخرى. | language | [ ] |
| `messages/en.json` `Site.bookingNotConnected` | DEMO preview: booking lookup is not connected, so no booking status can be shown here. | معاينة DEMO: متابعة الحجوزات غير متصلة، ولن تظهر حالة حجز هنا. | language | [ ] |
| `messages/en.json` `Site.awaiting_payment` | Awaiting deposit | في انتظار العربون | language | [ ] |
| `messages/en.json` `Site.pending` | Under review | قيد المراجعة | language | [ ] |
| `messages/en.json` `Site.confirmed` | Confirmed | مؤكد | language | [ ] |
| `messages/en.json` `Site.completed` | Trip completed | تمت الرحلة | language | [ ] |
| `messages/en.json` `Site.cancelled` | Cancelled | ملغي | language | [ ] |
| `messages/en.json` `Site.tripLabel` | Trip | الرحلة | language | [ ] |
| `messages/en.json` `Site.totalAmount` | Total | الإجمالي | language | [ ] |
| `messages/en.json` `Site.depositAmount` | Deposit requested | العربون المطلوب | language | [ ] |
| `messages/en.json` `Site.paidAmount` | Paid | المبلغ المدفوع | language | [ ] |
| `messages/en.json` `Site.holdDeadline` | Seat hold expires | تنتهي مهلة تثبيت الأماكن | language | [ ] |
| `messages/en.json` `Site.paymentInfo` | Manual payment methods | طرق الدفع اليدوي | language | [ ] |
| `messages/en.json` `Site.instapay` | InstaPay | إنستاباي | language | [ ] |
| `messages/en.json` `Site.wallet` | Wallet | المحفظة | language | [ ] |
| `messages/en.json` `Site.accountHolder` | Account holder | اسم صاحب الحساب | language | [ ] |
| `messages/en.json` `Site.paymentInstructions` | Payment instructions | تعليمات الدفع | language | [ ] |
| `messages/en.json` `Site.emailBookingAdminSubject` | New booking request {ref} | طلب حجز جديد {ref} | language | [ ] |
| `messages/en.json` `Site.emailBookingCustomerSubject` | We received booking request {ref} | استلمنا طلب الحجز {ref} | language | [ ] |
| `messages/en.json` `Site.emailBookingAwaitingPaymentSubject` | Payment details for booking {ref} | بيانات دفع الحجز {ref} | language | [ ] |
| `messages/en.json` `Site.emailBookingConfirmedSubject` | Booking {ref} confirmed | تم تأكيد الحجز {ref} | language | [ ] |
| `messages/en.json` `Site.emailBookingCancelledSubject` | Booking {ref} cancelled | تم إلغاء الحجز {ref} | language | [ ] |
| `messages/en.json` `Site.emailBookingTimeNotSpecified` | Not specified | غير محدد | language | [ ] |
| `messages/en.json` `Site.emailInquirySubject` | New inquiry | طلب تواصل جديد | language | [ ] |

## Media alt text (`media_assets`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `media_assets[b1000000-0000-4000-8000-000000000001].alt_en` | Sailboat icon from the Travel with Abdallah logo | رمز الشراع الخاص بشعار سافر مع عبدالله | language | [ ] |
| `media_assets[b1000000-0000-4000-8000-000000000002].alt_en` | Travel with Abdallah wordmark | شعار سافر مع عبدالله بالاسم | language | [ ] |
| `media_assets[b1000000-0000-4000-8000-000000000003].alt_en` | Travel with Abdallah logo in white for dark backgrounds | شعار سافر مع عبدالله بالأبيض للخلفيات الداكنة | language | [ ] |
| `media_assets[b1000000-0000-4000-8000-000000000004].alt_en` | Sand dunes — illustrative, not the trip destination | كثبان رملية — صورة توضيحية وليست لوجهة الرحلة | language | [ ] |
| `media_assets[b1000000-0000-4000-8000-000000000005].alt_en` | A beach — illustrative, not the trip destination | شاطئ — صورة توضيحية وليست لوجهة الرحلة | language | [ ] |
| `media_assets[b1000000-0000-4000-8000-000000000006].alt_en` | A yacht — illustrative, not the trip vessel | يخت — صورة توضيحية وليست ليخت الرحلة | language | [ ] |

## Destinations (`destinations`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `destinations[fayoum].name_en` | Fayoum | الفيوم | language | [ ] |
| `destinations[fayoum].description_en` | An oasis close to Cairo with Lake Qarun, the Wadi El Rayan protected area and quiet villages. It suits day trips well. | واحة قريبة من القاهرة، تضم بحيرة قارون ومحمية وادي الريان وقرى هادئة، وتناسب رحلات اليوم الواحد. | language | [ ] |
| `destinations[fayoum].best_time_en` | October to April, when the weather is mild. | من أكتوبر إلى أبريل حيث يكون الطقس معتدلًا. | language | [ ] |
| `destinations[fayoum].cover_image_alt_en` | Sand dunes. An illustrative photo, not a picture of Fayoum. | كثبان رملية. صورة توضيحية وليست صورة للفيوم. | language | [ ] |
| `destinations[fayoum].seo_title_en` | Fayoum Trips \| Day Use and Wadi El Rayan | رحلات الفيوم \| داي يوز ووادي الريان | language | [ ] |
| `destinations[fayoum].seo_description_en` | One-day trips to Fayoum and Wadi El Rayan with transport from Cairo and Giza. | رحلات يوم واحد إلى الفيوم ووادي الريان مع مواصلات من القاهرة والجيزة. | language | [ ] |
| `destinations[ain-sokhna].name_en` | Ain Sokhna | العين السخنة | language | [ ] |
| `destinations[ain-sokhna].description_en` | A Gulf of Suez coast resort area close to Cairo, well suited to yacht days and weekend breaks. | مصيف على خليج السويس قريب من القاهرة، مناسب لرحلات اليخوت وعطلات نهاية الأسبوع. | language | [ ] |
| `destinations[ain-sokhna].best_time_en` | Spring and autumn for outings, summer for swimming. | الربيع والخريف للتنزه، والصيف للسباحة. | language | [ ] |
| `destinations[ain-sokhna].cover_image_alt_en` | A beach. An illustrative photo, not a picture of Ain Sokhna. | شاطئ. صورة توضيحية وليست صورة للعين السخنة. | language | [ ] |
| `destinations[ain-sokhna].seo_title_en` | Ain Sokhna Trips \| Yachts and Stay Packages | رحلات العين السخنة \| يخوت وباقات إقامة | language | [ ] |
| `destinations[ain-sokhna].seo_description_en` | Yacht trips and stay packages in Ain Sokhna with upcoming dates. | رحلات يخوت وباقات إقامة في العين السخنة بمواعيد قريبة. | language | [ ] |
| `destinations[hurghada].name_en` | Hurghada | الغردقة | language | [ ] |
| `destinations[hurghada].description_en` | A Red Sea city known for its beaches, diving and snorkelling. It suits longer stay packages. | مدينة على البحر الأحمر معروفة بالشواطئ والغوص والسنوركل، وتناسب الباقات الأطول. | language | [ ] |
| `destinations[hurghada].best_time_en` | All year round, and especially from March to May and September to November. | على مدار العام، وأفضل الأوقات من مارس إلى مايو ومن سبتمبر إلى نوفمبر. | language | [ ] |
| `destinations[hurghada].cover_image_alt_en` | A tropical beach. An illustrative photo, not a picture of Hurghada. | شاطئ استوائي. صورة توضيحية وليست صورة للغردقة. | language | [ ] |
| `destinations[hurghada].seo_title_en` | Hurghada Trips \| Stay Packages and Boat Days | رحلات الغردقة \| باقات إقامة ورحلات بحرية | language | [ ] |
| `destinations[hurghada].seo_description_en` | Stay packages and boat days in Hurghada with upcoming dates. | باقات إقامة ورحلات بحرية في الغردقة بمواعيد قريبة. | language | [ ] |
| `destinations[cairo-giza].name_en` | Cairo and Giza | القاهرة والجيزة | language | [ ] |
| `destinations[cairo-giza].description_en` | The historic heart of Egypt, home to the Pyramids, the Sphinx and Saqqara. It is ideal for one-day sightseeing tours. | قلب مصر التاريخي، حيث الأهرامات وأبو الهول وسقارة، وتصلح لرحلات المعالم في يوم واحد. | language | [ ] |
| `destinations[cairo-giza].best_time_en` | October to April for cooler weather. | من أكتوبر إلى أبريل لطقس أخف. | language | [ ] |
| `destinations[cairo-giza].seo_title_en` | Cairo and Giza Trips \| Pyramids and Saqqara | رحلات القاهرة والجيزة \| الأهرامات وسقارة | language | [ ] |
| `destinations[cairo-giza].seo_description_en` | One-day sightseeing trips in Cairo and Giza. | رحلات معالم ليوم واحد في القاهرة والجيزة. | language | [ ] |

## Trip types (`trip_types`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `trip_types[day-use].name_en` | Day use | داي يوز | language | [ ] |
| `trip_types[day-use].intro_en` | A full day at a great spot with transport and a supervisor, and you are back the same day. | يوم كامل في مكان مميز مع مواصلات ومشرف، وتعود في نفس اليوم. | language | [ ] |
| `trip_types[day-use].seo_title_en` | Day-Use Trips | رحلات داي يوز | language | [ ] |
| `trip_types[day-use].seo_description_en` | One-day day-use trips with transport from Cairo and Giza. | رحلات داي يوز ليوم واحد مع مواصلات من القاهرة والجيزة. | language | [ ] |
| `trip_types[yachts].name_en` | Yachts and boats | يخوت ولانشات | language | [ ] |
| `trip_types[yachts].intro_en` | Sea trips by yacht or boat with time to swim and relax. | رحلات بحرية بيخت أو لانش مع وقت للسباحة والاسترخاء. | language | [ ] |
| `trip_types[yachts].seo_title_en` | Yacht and Boat Trips | رحلات يخوت ولانشات | language | [ ] |
| `trip_types[yachts].seo_description_en` | Yacht and boat trips in Ain Sokhna and Hurghada. | رحلات يخوت ولانشات في العين السخنة والغردقة. | language | [ ] |
| `trip_types[packages].name_en` | Stay packages | باقات إقامة | language | [ ] |
| `trip_types[packages].intro_en` | A stay of one night or more, with the transport and activities listed in each package. | إقامة لليلة أو أكثر مع المواصلات والأنشطة المذكورة في كل باقة. | language | [ ] |
| `trip_types[packages].seo_title_en` | Stay Packages | باقات إقامة | language | [ ] |
| `trip_types[packages].seo_description_en` | Stay packages in Hurghada and Ain Sokhna. | باقات إقامة في الغردقة والعين السخنة. | language | [ ] |
| `trip_types[sightseeing].name_en` | Egypt sightseeing | معالم مصر | language | [ ] |
| `trip_types[sightseeing].intro_en` | One-day tours of well-known landmarks with a guide and transport. | جولات ليوم واحد لأشهر المعالم مع مرشد ومواصلات. | language | [ ] |
| `trip_types[sightseeing].seo_title_en` | Egypt Sightseeing Tours | رحلات معالم مصر | language | [ ] |
| `trip_types[sightseeing].seo_description_en` | One-day landmark tours in Cairo and Giza. | جولات معالم ليوم واحد في القاهرة والجيزة. | language | [ ] |

## Pickup points (`pickup_points`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `pickup_points[a3000000-0000-4000-8000-000000000001].name_en` | Cairo - sample pickup point | القاهرة - نقطة تحرك تجريبية | language, owner-facts | [ ] |
| `pickup_points[a3000000-0000-4000-8000-000000000001].city_en` | Cairo | القاهرة | language, owner-facts | [ ] |
| `pickup_points[a3000000-0000-4000-8000-000000000001].address_note_en` | The real address is set by the owner. | العنوان الفعلي يحدده صاحب الشركة. | language, owner-facts | [ ] |
| `pickup_points[a3000000-0000-4000-8000-000000000002].name_en` | Giza - Remaya Square | الجيزة - ميدان الرماية | language, owner-facts | [ ] |
| `pickup_points[a3000000-0000-4000-8000-000000000002].city_en` | Giza | الجيزة | language, owner-facts | [ ] |
| `pickup_points[a3000000-0000-4000-8000-000000000002].address_note_en` | An example from the specification, to be confirmed by the owner. | مثال من وثيقة المواصفات. يؤكده صاحب الشركة. | language, owner-facts | [ ] |
| `pickup_points[a3000000-0000-4000-8000-000000000003].name_en` | Fayoum - sample pickup point | الفيوم - نقطة تحرك تجريبية | language, owner-facts | [ ] |
| `pickup_points[a3000000-0000-4000-8000-000000000003].city_en` | Fayoum | الفيوم | language, owner-facts | [ ] |
| `pickup_points[a3000000-0000-4000-8000-000000000003].address_note_en` | The real address is set by the owner. | العنوان الفعلي يحدده صاحب الشركة. | language, owner-facts | [ ] |

## Trips (`trips`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `trips[fayoum-wadi-el-rayan-day-use].title_en` | Wadi El Rayan Day Use, Fayoum | داي يوز وادي الريان في الفيوم | language, owner-facts | [ ] |
| `trips[fayoum-wadi-el-rayan-day-use].summary_en` | A full day at the Wadi El Rayan waterfalls, lakes and dunes, with transport from Cairo and Giza. | يوم كامل عند شلالات وادي الريان وبحيراته وكثبانه، مع مواصلات من القاهرة والجيزة. | language, owner-facts | [ ] |
| `trips[fayoum-wadi-el-rayan-day-use].description_en` | We leave Cairo and Giza in the morning and drive to Fayoum, then spend the day in the Wadi El Rayan protected area between the waterfalls, the lakes and the dunes. There is free time for photos and rest, plus lunch, and we head back in the evening. | نتحرك صباحًا من القاهرة والجيزة إلى الفيوم، ثم نقضي اليوم في محمية وادي الريان بين الشلالات والبحيرات والكثبان. تتخلل اليوم فترات حرة للراحة والتصوير ووجبة غداء، ثم نعود في المساء. | language, owner-facts | [ ] |
| `trips[fayoum-wadi-el-rayan-day-use].duration_label_en` | One day (about 12 hours) | يوم واحد (حوالي 12 ساعة) | language, owner-facts | [ ] |
| `trips[fayoum-wadi-el-rayan-day-use].includes_en` | Air-conditioned round-trip transport; Protected area entrance fee; A trip supervisor all day; Drinking water | مواصلات مكيفة ذهابًا وإيابًا; رسوم دخول المحمية; مشرف رحلة طوال اليوم; مياه شرب | language, owner-facts | [ ] |
| `trips[fayoum-wadi-el-rayan-day-use].excludes_en` | Lunch (available as an add-on); Personal expenses; Optional activities | وجبة الغداء (يمكن إضافتها); المصروفات الشخصية; الأنشطة الاختيارية | language, owner-facts | [ ] |
| `trips[fayoum-wadi-el-rayan-day-use].what_to_bring_en` | Light clothes and a hat; Sunglasses and sunscreen; Comfortable walking shoes; Spare clothes in case you get wet | ملابس خفيفة وقبعة; نظارة شمس وواقي شمس; حذاء مريح للمشي; ملابس إضافية للبلل | language, owner-facts | [ ] |
| `trips[fayoum-wadi-el-rayan-day-use].cancellation_note_en` | Sample text: the final cancellation policy will be confirmed by the company before launch. | نص تجريبي: سياسة الإلغاء النهائية تؤكدها الشركة قبل الإطلاق. | language, owner-facts | [ ] |
| `trips[fayoum-wadi-el-rayan-day-use].seo_title_en` | Wadi El Rayan Day Use from Cairo | داي يوز وادي الريان الفيوم | language, owner-facts | [ ] |
| `trips[fayoum-wadi-el-rayan-day-use].seo_description_en` | A one-day trip to Wadi El Rayan in Fayoum with transport from Cairo and Giza. | رحلة يوم واحد إلى وادي الريان في الفيوم مع مواصلات من القاهرة والجيزة. | language, owner-facts | [ ] |
| `trips[fayoum-tunis-village-qarun-day-use].title_en` | Tunis Village and Lake Qarun Day Use | داي يوز قرية تونس وبحيرة قارون | language, owner-facts | [ ] |
| `trips[fayoum-tunis-village-qarun-day-use].summary_en` | A relaxed day in Tunis Village by Lake Qarun, with time to rest and wander. | يوم هادئ في قرية تونس على بحيرة قارون مع وقت للراحة والتجول. | language, owner-facts | [ ] |
| `trips[fayoum-tunis-village-qarun-day-use].description_en` | A slow-paced trip to Tunis Village and Lake Qarun, good for families and photography lovers. We spend the day between the lake and the village, with lunch and a rest. | رحلة بإيقاع هادئ إلى قرية تونس وبحيرة قارون، مناسبة للعائلات ومحبي التصوير. نقضي الوقت بين البحيرة والقرية مع غداء وفترة راحة. | language, owner-facts | [ ] |
| `trips[fayoum-tunis-village-qarun-day-use].duration_label_en` | One day (about 11 hours) | يوم واحد (حوالي 11 ساعة) | language, owner-facts | [ ] |
| `trips[fayoum-tunis-village-qarun-day-use].includes_en` | Air-conditioned round-trip transport; A trip supervisor; Drinking water | مواصلات مكيفة ذهابًا وإيابًا; مشرف رحلة; مياه شرب | language, owner-facts | [ ] |
| `trips[fayoum-tunis-village-qarun-day-use].excludes_en` | Lunch; Personal purchases | وجبة الغداء; المشتريات الشخصية | language, owner-facts | [ ] |
| `trips[fayoum-tunis-village-qarun-day-use].what_to_bring_en` | Comfortable clothes; A camera or phone for photos; Some cash for souvenirs | ملابس مريحة; كاميرا أو هاتف للتصوير; نقود لشراء الهدايا | language, owner-facts | [ ] |
| `trips[fayoum-tunis-village-qarun-day-use].cancellation_note_en` | Sample text: the final cancellation policy will be confirmed by the company before launch. | نص تجريبي: سياسة الإلغاء النهائية تؤكدها الشركة قبل الإطلاق. | language, owner-facts | [ ] |
| `trips[fayoum-tunis-village-qarun-day-use].seo_title_en` | Tunis Village and Lake Qarun Day Trip | داي يوز قرية تونس وبحيرة قارون | language, owner-facts | [ ] |
| `trips[fayoum-tunis-village-qarun-day-use].seo_description_en` | A one-day trip to Tunis Village and Lake Qarun in Fayoum. | رحلة يوم واحد إلى قرية تونس وبحيرة قارون في الفيوم. | language, owner-facts | [ ] |
| `trips[ain-sokhna-yacht-day].title_en` | A Yacht Day in Ain Sokhna | يوم على يخت في العين السخنة | language, owner-facts | [ ] |
| `trips[ain-sokhna-yacht-day].summary_en` | A one-day sea trip on a yacht with time to swim and relax. | رحلة بحرية ليوم واحد على يخت مع وقت للسباحة والاسترخاء. | language, owner-facts | [ ] |
| `trips[ain-sokhna-yacht-day].description_en` | We leave Cairo and Giza in the morning for Ain Sokhna, then sail on a yacht for several hours with stops for swimming and relaxing, and return in the evening. Places are limited. | نتحرك صباحًا من القاهرة والجيزة إلى العين السخنة، ثم نبحر على يخت لعدة ساعات مع فترات للسباحة والاسترخاء، ونعود في المساء. عدد الأماكن محدود. | language, owner-facts | [ ] |
| `trips[ain-sokhna-yacht-day].duration_label_en` | One day (about 12 hours) | يوم واحد (حوالي 12 ساعة) | language, owner-facts | [ ] |
| `trips[ain-sokhna-yacht-day].includes_en` | Air-conditioned transport from Cairo and Giza; The yacht trip; Life jackets; Water and soft drinks | مواصلات مكيفة من القاهرة والجيزة; رحلة اليخت; سترات نجاة; مياه ومشروبات باردة | language, owner-facts | [ ] |
| `trips[ain-sokhna-yacht-day].excludes_en` | Lunch (available as an add-on); Personal expenses | وجبة الغداء (يمكن إضافتها); المصروفات الشخصية | language, owner-facts | [ ] |
| `trips[ain-sokhna-yacht-day].what_to_bring_en` | Swimwear and a towel; Sunscreen and sunglasses; Deck-friendly shoes | ملابس سباحة ومنشفة; واقي شمس ونظارة; حذاء مناسب للمركب | language, owner-facts | [ ] |
| `trips[ain-sokhna-yacht-day].cancellation_note_en` | Sample text: the final cancellation policy will be confirmed by the company before launch. | نص تجريبي: سياسة الإلغاء النهائية تؤكدها الشركة قبل الإطلاق. | language, owner-facts | [ ] |
| `trips[ain-sokhna-yacht-day].seo_title_en` | Ain Sokhna Yacht Trip | رحلة يخت العين السخنة | language, owner-facts | [ ] |
| `trips[ain-sokhna-yacht-day].seo_description_en` | A one-day yacht trip in Ain Sokhna with transport from Cairo and Giza. | رحلة يخت ليوم واحد في العين السخنة مع مواصلات من القاهرة والجيزة. | language, owner-facts | [ ] |
| `trips[ain-sokhna-weekend-stay-package].title_en` | Ain Sokhna Weekend Stay Package | باقة إقامة نهاية أسبوع في العين السخنة | language, owner-facts | [ ] |
| `trips[ain-sokhna-weekend-stay-package].summary_en` | One night in Ain Sokhna with transport and a beach day. | ليلة واحدة في العين السخنة مع المواصلات ويوم على الشاطئ. | language, owner-facts | [ ] |
| `trips[ain-sokhna-weekend-stay-package].description_en` | A short weekend package: we travel from Cairo and Giza, stay one night in Ain Sokhna, spend a day at the beach and return. The company confirms the accommodation details for each date. | باقة قصيرة لنهاية الأسبوع: نتحرك من القاهرة والجيزة، ونقيم ليلة في العين السخنة، ونقضي يومًا على الشاطئ ثم نعود. تفاصيل الإقامة تؤكدها الشركة لكل موعد. | language, owner-facts | [ ] |
| `trips[ain-sokhna-weekend-stay-package].duration_label_en` | Two days, one night | يومان وليلة | language, owner-facts | [ ] |
| `trips[ain-sokhna-weekend-stay-package].includes_en` | Air-conditioned round-trip transport; One night's accommodation; Breakfast; A trip supervisor | مواصلات مكيفة ذهابًا وإيابًا; إقامة ليلة واحدة; وجبة إفطار; مشرف رحلة | language, owner-facts | [ ] |
| `trips[ain-sokhna-weekend-stay-package].excludes_en` | Lunch and dinner; Optional activities; Personal expenses | الغداء والعشاء; الأنشطة الاختيارية; المصروفات الشخصية | language, owner-facts | [ ] |
| `trips[ain-sokhna-weekend-stay-package].what_to_bring_en` | Swimwear; Clothes for the evening; Personal care items | ملابس سباحة; ملابس للمساء; أدوات العناية الشخصية | language, owner-facts | [ ] |
| `trips[ain-sokhna-weekend-stay-package].cancellation_note_en` | Sample text: the final cancellation policy will be confirmed by the company before launch. | نص تجريبي: سياسة الإلغاء النهائية تؤكدها الشركة قبل الإطلاق. | language, owner-facts | [ ] |
| `trips[ain-sokhna-weekend-stay-package].seo_title_en` | Ain Sokhna Weekend Package | باقة إقامة العين السخنة | language, owner-facts | [ ] |
| `trips[ain-sokhna-weekend-stay-package].seo_description_en` | A one-night stay package in Ain Sokhna with transport. | باقة إقامة ليلة في العين السخنة مع المواصلات. | language, owner-facts | [ ] |
| `trips[hurghada-3-nights-stay-package].title_en` | Hurghada 3-Night Stay Package | باقة إقامة الغردقة 3 ليالٍ | language, owner-facts | [ ] |
| `trips[hurghada-3-nights-stay-package].summary_en` | Four days and three nights in Hurghada with transport and free time at the beach. | أربعة أيام وثلاث ليالٍ في الغردقة مع المواصلات وأوقات حرة على الشاطئ. | language, owner-facts | [ ] |
| `trips[hurghada-3-nights-stay-package].description_en` | A longer package for enjoying the Red Sea: transport from Cairo and Giza, three nights of accommodation and open days at the beach, with the option to add a boat day. The company confirms the accommodation details for each date. | باقة أطول للاستمتاع بالبحر الأحمر: مواصلات من القاهرة والجيزة، وإقامة ثلاث ليالٍ، وأيام مفتوحة على الشاطئ مع إمكانية إضافة رحلة بحرية. تفاصيل الإقامة تؤكدها الشركة لكل موعد. | language, owner-facts | [ ] |
| `trips[hurghada-3-nights-stay-package].duration_label_en` | 4 days, 3 nights | 4 أيام و3 ليالٍ | language, owner-facts | [ ] |
| `trips[hurghada-3-nights-stay-package].includes_en` | Air-conditioned round-trip transport; 3 nights' accommodation; Daily breakfast; A trip supervisor | مواصلات مكيفة ذهابًا وإيابًا; إقامة 3 ليالٍ; وجبة إفطار يوميًا; مشرف رحلة | language, owner-facts | [ ] |
| `trips[hurghada-3-nights-stay-package].excludes_en` | Lunch and dinner; Optional boat trips; Personal expenses | الغداء والعشاء; الرحلات البحرية الاختيارية; المصروفات الشخصية | language, owner-facts | [ ] |
| `trips[hurghada-3-nights-stay-package].what_to_bring_en` | Swimwear and a towel; Sunscreen; Any personal medication; Your ID card | ملابس سباحة ومنشفة; واقي شمس; أدوية شخصية إن وجدت; بطاقة الهوية | language, owner-facts | [ ] |
| `trips[hurghada-3-nights-stay-package].cancellation_note_en` | Sample text: the final cancellation policy will be confirmed by the company before launch. | نص تجريبي: سياسة الإلغاء النهائية تؤكدها الشركة قبل الإطلاق. | language, owner-facts | [ ] |
| `trips[hurghada-3-nights-stay-package].seo_title_en` | Hurghada 3-Night Package | باقة إقامة الغردقة 3 ليالٍ | language, owner-facts | [ ] |
| `trips[hurghada-3-nights-stay-package].seo_description_en` | A 4-day, 3-night stay package in Hurghada with transport. | باقة إقامة 4 أيام و3 ليالٍ في الغردقة مع المواصلات. | language, owner-facts | [ ] |
| `trips[hurghada-boat-snorkeling-day].title_en` | Hurghada Boat and Snorkelling Day | يوم بحري وسنوركل في الغردقة | language, owner-facts | [ ] |
| `trips[hurghada-boat-snorkeling-day].summary_en` | A day on a boat with snorkelling, swimming and lunch on board. | يوم على لانش مع السنوركل والسباحة وغداء على المركب. | language, owner-facts | [ ] |
| `trips[hurghada-boat-snorkeling-day].description_en` | A one-day boat trip for guests staying in Hurghada: we sail to two snorkelling spots with time to swim and have lunch on board. The company confirms the equipment and the exact spots. | رحلة بحرية ليوم واحد للمقيمين في الغردقة: نبحر على لانش إلى موقعين للسنوركل مع وقت للسباحة وغداء على المركب. المعدات وعدد المواقع تؤكدها الشركة. | language, owner-facts | [ ] |
| `trips[hurghada-boat-snorkeling-day].duration_label_en` | One day (about 7 hours) | يوم واحد (حوالي 7 ساعات) | language, owner-facts | [ ] |
| `trips[hurghada-boat-snorkeling-day].includes_en` | The boat trip; Snorkelling equipment; Lunch on board; Water and drinks | رحلة اللانش; معدات السنوركل; غداء على المركب; مياه ومشروبات | language, owner-facts | [ ] |
| `trips[hurghada-boat-snorkeling-day].excludes_en` | Transport from your hotel to the marina; Personal expenses | المواصلات من الفندق إلى المرسى; المصروفات الشخصية | language, owner-facts | [ ] |
| `trips[hurghada-boat-snorkeling-day].what_to_bring_en` | Swimwear and a towel; Sunscreen; A change of clothes | ملابس سباحة ومنشفة; واقي شمس; ملابس للتغيير | language, owner-facts | [ ] |
| `trips[hurghada-boat-snorkeling-day].cancellation_note_en` | Sample text: the final cancellation policy will be confirmed by the company before launch. | نص تجريبي: سياسة الإلغاء النهائية تؤكدها الشركة قبل الإطلاق. | language, owner-facts | [ ] |
| `trips[hurghada-boat-snorkeling-day].seo_title_en` | Hurghada Boat and Snorkelling Trip | رحلة بحرية وسنوركل الغردقة | language, owner-facts | [ ] |
| `trips[hurghada-boat-snorkeling-day].seo_description_en` | A one-day boat and snorkelling trip in Hurghada. | رحلة لانش وسنوركل ليوم واحد في الغردقة. | language, owner-facts | [ ] |
| `trips[giza-pyramids-sphinx-day-tour].title_en` | Giza Pyramids and Sphinx Day Tour | جولة الأهرامات وأبو الهول | language, owner-facts | [ ] |
| `trips[giza-pyramids-sphinx-day-tour].summary_en` | A one-day tour of the Pyramids plateau and the Sphinx with a guide. | جولة ليوم واحد في هضبة الأهرامات وأبو الهول مع مرشد. | language, owner-facts | [ ] |
| `trips[giza-pyramids-sphinx-day-tour].description_en` | A relaxed tour of the Giza plateau with a guide who explains the history of the site, time for photos and a visit to the Sphinx. The company confirms the entrance ticket details for each date. | جولة مريحة في هضبة الأهرامات مع مرشد يشرح تاريخ المكان، ووقت للتصوير ثم زيارة أبو الهول. تؤكد الشركة تفاصيل تذاكر الدخول لكل موعد. | language, owner-facts | [ ] |
| `trips[giza-pyramids-sphinx-day-tour].duration_label_en` | One day (about 6 hours) | يوم واحد (حوالي 6 ساعات) | language, owner-facts | [ ] |
| `trips[giza-pyramids-sphinx-day-tour].includes_en` | Air-conditioned transport; A tour guide; Drinking water | مواصلات مكيفة; مرشد سياحي; مياه شرب | language, owner-facts | [ ] |
| `trips[giza-pyramids-sphinx-day-tour].excludes_en` | Entrance tickets (confirmed by the company); Camel rides; Personal expenses | تذاكر الدخول (تؤكدها الشركة); ركوب الجمال; المصروفات الشخصية | language, owner-facts | [ ] |
| `trips[giza-pyramids-sphinx-day-tour].what_to_bring_en` | Comfortable shoes; A hat and sunscreen; Extra water | حذاء مريح; قبعة وواقي شمس; مياه إضافية | language, owner-facts | [ ] |
| `trips[giza-pyramids-sphinx-day-tour].cancellation_note_en` | Sample text: the final cancellation policy will be confirmed by the company before launch. | نص تجريبي: سياسة الإلغاء النهائية تؤكدها الشركة قبل الإطلاق. | language, owner-facts | [ ] |
| `trips[giza-pyramids-sphinx-day-tour].seo_title_en` | Pyramids and Sphinx Day Tour | جولة الأهرامات وأبو الهول | language, owner-facts | [ ] |
| `trips[giza-pyramids-sphinx-day-tour].seo_description_en` | A one-day tour of the Pyramids and the Sphinx with a guide. | جولة ليوم واحد في الأهرامات وأبو الهول مع مرشد. | language, owner-facts | [ ] |
| `trips[saqqara-memphis-day-tour].title_en` | Saqqara and Memphis Day Tour | جولة سقارة وممفيس | language, owner-facts | [ ] |
| `trips[saqqara-memphis-day-tour].summary_en` | A one-day tour of Saqqara and Memphis with a guide. | جولة ليوم واحد لزيارة سقارة وممفيس مع مرشد. | language, owner-facts | [ ] |
| `trips[saqqara-memphis-day-tour].description_en` | A calm tour away from the crowds to visit the Saqqara area and the Step Pyramid of Djoser, then the Memphis open-air museum, with a guide and an optional lunch. The company confirms the entrance ticket details for each date. | جولة هادئة بعيدًا عن الزحام لزيارة منطقة سقارة وهرم زوسر المدرج ثم متحف ممفيس المفتوح، مع مرشد وغداء اختياري. تؤكد الشركة تفاصيل تذاكر الدخول لكل موعد. | language, owner-facts | [ ] |
| `trips[saqqara-memphis-day-tour].duration_label_en` | One day (about 7 hours) | يوم واحد (حوالي 7 ساعات) | language, owner-facts | [ ] |
| `trips[saqqara-memphis-day-tour].includes_en` | Air-conditioned transport; A tour guide; Drinking water | مواصلات مكيفة; مرشد سياحي; مياه شرب | language, owner-facts | [ ] |
| `trips[saqqara-memphis-day-tour].excludes_en` | Entrance tickets (confirmed by the company); Lunch; Personal expenses | تذاكر الدخول (تؤكدها الشركة); وجبة الغداء; المصروفات الشخصية | language, owner-facts | [ ] |
| `trips[saqqara-memphis-day-tour].what_to_bring_en` | Comfortable shoes; A hat and sunscreen; Extra water | حذاء مريح; قبعة وواقي شمس; مياه إضافية | language, owner-facts | [ ] |
| `trips[saqqara-memphis-day-tour].cancellation_note_en` | Sample text: the final cancellation policy will be confirmed by the company before launch. | نص تجريبي: سياسة الإلغاء النهائية تؤكدها الشركة قبل الإطلاق. | language, owner-facts | [ ] |
| `trips[saqqara-memphis-day-tour].seo_title_en` | Saqqara and Memphis Tour | جولة سقارة وممفيس | language, owner-facts | [ ] |
| `trips[saqqara-memphis-day-tour].seo_description_en` | A one-day tour of Saqqara and Memphis with a guide. | جولة ليوم واحد في سقارة وممفيس مع مرشد. | language, owner-facts | [ ] |

## Trip image alt text (`trip_images`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `trip_images[a5000000-0000-4000-8000-000000000011].alt_en` | Sand dunes. An illustrative photo, not a picture of Wadi El Rayan. | كثبان رملية. صورة توضيحية وليست صورة لوادي الريان. | language | [ ] |
| `trip_images[a5000000-0000-4000-8000-000000000021].alt_en` | Sand dunes. An illustrative photo, not a picture of Tunis Village. | كثبان رملية. صورة توضيحية وليست صورة لقرية تونس. | language | [ ] |
| `trip_images[a5000000-0000-4000-8000-000000000031].alt_en` | A white yacht on open water. An illustrative photo, not the yacht used on this trip. | يخت أبيض في مياه مفتوحة. صورة توضيحية وليست صورة اليخت المستخدم. | language | [ ] |
| `trip_images[a5000000-0000-4000-8000-000000000041].alt_en` | A tropical beach. An illustrative photo, not a picture of the accommodation. | شاطئ استوائي. صورة توضيحية وليست صورة مكان الإقامة. | language | [ ] |
| `trip_images[a5000000-0000-4000-8000-000000000051].alt_en` | A tropical beach. An illustrative photo, not a picture of the hotel or of Hurghada. | شاطئ استوائي. صورة توضيحية وليست صورة الفندق أو الغردقة. | language | [ ] |
| `trip_images[a5000000-0000-4000-8000-000000000061].alt_en` | A tropical beach. An illustrative photo, not a picture of the trip's snorkelling spots. | شاطئ استوائي. صورة توضيحية وليست صورة مواقع الرحلة. | language | [ ] |

## Trip itinerary (`trip_itinerary_items`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000101].title_en` | Meet and depart | التجمع والتحرك | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000101].description_en` | We meet at the pickup point you chose and set off for Fayoum. | نلتقي في نقطة التحرك التي اخترتها ونتحرك إلى الفيوم. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000102].title_en` | The Wadi El Rayan waterfalls | شلالات وادي الريان | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000102].description_en` | We visit the waterfalls and the lakes, with time for photos. | نزور الشلالات والبحيرات مع وقت للتصوير. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000103].title_en` | Lunch and rest | الغداء والراحة | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000103].description_en` | Lunch and a rest in the protected area. | وقت للغداء والراحة في المحمية. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000104].title_en` | The sand dunes | الكثبان الرملية | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000104].description_en` | Free time among the dunes before we return to Cairo. | وقت حر بين الكثبان قبل العودة إلى القاهرة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000201].title_en` | Meet and depart | التجمع والتحرك | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000201].description_en` | We leave from the pickup point you chose and head to Fayoum. | نتحرك من نقطة التحرك التي اخترتها إلى الفيوم. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000202].title_en` | Lake Qarun | بحيرة قارون | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000202].description_en` | We spend time on the shore of the lake. | نقضي وقتًا على ضفاف البحيرة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000203].title_en` | Lunch in the village | الغداء في القرية | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000203].description_en` | Lunch and time to wander around Tunis Village. | غداء ووقت للتجول في قرية تونس. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000204].title_en` | Return | العودة | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000204].description_en` | We return to the pickup points. | نعود إلى نقاط التحرك. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000301].title_en` | Meet and depart | التجمع والتحرك | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000301].description_en` | We leave Cairo and Giza for Ain Sokhna. | نتحرك من القاهرة والجيزة إلى العين السخنة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000302].title_en` | Setting sail | الإبحار | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000302].description_en` | We board the yacht and begin the sea trip. | نصعد إلى اليخت ونبدأ الرحلة البحرية. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000303].title_en` | Swimming and relaxing | السباحة والاسترخاء | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000303].description_en` | Time to swim, and lunch on board. | وقت للسباحة وللغداء على متن اليخت. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000304].title_en` | Return | العودة | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000304].description_en` | We return to the port and then to Cairo and Giza. | نعود إلى الميناء ثم إلى القاهرة والجيزة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000401].title_en` | Travel to Ain Sokhna | التحرك إلى العين السخنة | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000401].description_en` | We leave Cairo and Giza and arrive at the accommodation. | نتحرك من القاهرة والجيزة ونصل إلى مكان الإقامة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000402].title_en` | Beach and relaxing | الشاطئ والاسترخاء | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000402].description_en` | Free time at the beach and the accommodation. | وقت حر على الشاطئ وفي مكان الإقامة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000403].title_en` | Breakfast and check-out | الإفطار والاستعداد للعودة | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000403].description_en` | We have breakfast and get ready to head back. | نتناول الإفطار ثم نستعد للعودة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000404].title_en` | Return | العودة | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000404].description_en` | We return to Cairo and Giza. | نعود إلى القاهرة والجيزة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000501].title_en` | Travel to Hurghada | التحرك إلى الغردقة | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000501].description_en` | We leave Cairo and Giza in the morning to arrive on the same day. | نتحرك صباحًا من القاهرة والجيزة للوصول في يوم التحرك. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000502].title_en` | Arrival and check-in | الوصول والاستقرار | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000502].description_en` | We arrive at the accommodation and check in for three nights. | نصل إلى مكان الإقامة ونستقر في الغرف لثلاث ليالٍ. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000503].title_en` | Free time at the beach | وقت حر على الشاطئ | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000503].description_en` | We spend the day at the beach and the accommodation. | نقضي اليوم على الشاطئ وفي مكان الإقامة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000504].title_en` | Free day at the beach | يوم حر على الشاطئ | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000504].description_en` | An open day for the beach or an optional trip. | يوم مفتوح للشاطئ أو لرحلة اختيارية. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000505].title_en` | Check-out and return | تسجيل الخروج والعودة | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000505].description_en` | We check out and head back to Cairo and Giza. | نغادر مكان الإقامة ونعود إلى القاهرة والجيزة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000601].title_en` | Boarding the boat | الصعود إلى اللانش | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000601].description_en` | We meet at the marina and set off. | نلتقي في المرسى ونبدأ الرحلة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000602].title_en` | Snorkelling | السنوركل | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000602].description_en` | Time to snorkel at the first spot. | وقت للسنوركل في الموقع الأول. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000603].title_en` | Lunch on board | الغداء على المركب | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000603].description_en` | Lunch, then time to swim and relax. | غداء ووقت للسباحة والاسترخاء. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000604].title_en` | Back to the marina | العودة إلى المرسى | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000604].description_en` | We return to the marina. | نعود إلى المرسى. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000701].title_en` | Meet and depart | التجمع والتحرك | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000701].description_en` | We meet at the pickup point and head to the Giza plateau. | نلتقي في نقطة التحرك ونتجه إلى هضبة الأهرامات. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000702].title_en` | The Giza plateau | هضبة الأهرامات | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000702].description_en` | A guided walk with time for photos. | جولة مع المرشد ووقت للتصوير. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000703].title_en` | The Sphinx | أبو الهول | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000703].description_en` | A visit to the Sphinx, then some free time. | زيارة أبو الهول ووقت حر. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000704].title_en` | Return | العودة | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000704].description_en` | We return to the pickup points. | نعود إلى نقاط التحرك. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000801].title_en` | Meet and depart | التجمع والتحرك | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000801].description_en` | We leave Cairo and Giza for Saqqara. | نتحرك من القاهرة والجيزة إلى سقارة. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000802].title_en` | Saqqara | سقارة | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000802].description_en` | A guided visit to the Step Pyramid of Djoser. | زيارة هرم زوسر المدرج مع المرشد. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000803].title_en` | Memphis | ممفيس | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000803].description_en` | A visit to the Memphis open-air museum. | زيارة متحف ممفيس المفتوح. | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000804].title_en` | Return | العودة | language, owner-facts | [ ] |
| `trip_itinerary_items[a6000000-0000-4000-8000-000000000804].description_en` | We return to the pickup points. | نعود إلى نقاط التحرك. | language, owner-facts | [ ] |

## Trip extras (`trip_extras`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `trip_extras[a9000000-0000-4000-8000-000000000011].name_en` | Lunch meal | وجبة غداء | language, owner-facts | [ ] |
| `trip_extras[a9000000-0000-4000-8000-000000000021].name_en` | Lunch meal | وجبة غداء | language, owner-facts | [ ] |
| `trip_extras[a9000000-0000-4000-8000-000000000031].name_en` | Seafood lunch | غداء مأكولات بحرية | language, owner-facts | [ ] |
| `trip_extras[a9000000-0000-4000-8000-000000000051].name_en` | Optional boat trip | رحلة بحرية اختيارية | language, owner-facts | [ ] |
| `trip_extras[a9000000-0000-4000-8000-000000000071].name_en` | Camel ride | ركوب الجمال | language, owner-facts | [ ] |
| `trip_extras[a9000000-0000-4000-8000-000000000081].name_en` | Lunch meal | وجبة غداء | language, owner-facts | [ ] |
| `trip_extras[a9000000-0000-4000-8000-000000000082].name_en` | Private guide for your group | مرشد خاص للمجموعة | language, owner-facts | [ ] |

## FAQ categories (`faq_categories`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `faq_categories[booking].name_en` | Booking | الحجز | language | [ ] |
| `faq_categories[payment].name_en` | Payment | الدفع | language | [ ] |
| `faq_categories[cancellation].name_en` | Cancellation | الإلغاء | language | [ ] |
| `faq_categories[children].name_en` | Children | الأطفال | language | [ ] |
| `faq_categories[transport].name_en` | Transport | المواصلات | language | [ ] |

## FAQs (`faqs`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `faqs[b7000000-0000-4000-8000-000000000001].question_en` | How do I book a trip? | كيف أحجز رحلة؟ | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000001].answer_en` | This is a DEMO with illustrative data. Booking requests and payments are not saved, and seats are not held in this mode. | هذه نسخة DEMO ببيانات توضيحية. لا تُحفظ طلبات الحجز أو المدفوعات ولا تُثبت الأماكن في هذا الوضع. | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000002].question_en` | Do I need an account to book? | هل أحتاج إلى حساب للحجز؟ | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000002].answer_en` | No. You only need your name and an Egyptian mobile number. | لا. يكفي أن تكتب اسمك ورقم موبايل مصري. | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000003].question_en` | How do I pay the deposit? | كيف أدفع العربون؟ | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000003].answer_en` | This is a DEMO with illustrative data. Booking requests and payments are not saved, and seats are not held in this mode. | هذه نسخة DEMO ببيانات توضيحية. لا تُحفظ طلبات الحجز أو المدفوعات ولا تُثبت الأماكن في هذا الوضع. | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000004].question_en` | Are my seats held while I pay? | هل تُحجز الأماكن أثناء الدفع؟ | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000004].answer_en` | This is a DEMO with illustrative data. Booking requests and payments are not saved, and seats are not held in this mode. | هذه نسخة DEMO ببيانات توضيحية. لا تُحفظ طلبات الحجز أو المدفوعات ولا تُثبت الأماكن في هذا الوضع. | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000005].question_en` | What is the cancellation policy? | ما سياسة الإلغاء؟ | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000005].answer_en` | The cancellation terms are shown on each trip page and on the cancellation and refund policy page. | تظهر شروط الإلغاء في صفحة كل رحلة وفي صفحة سياسة الإلغاء والاسترجاع. | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000006].question_en` | Do children pay? | هل يدفع الأطفال؟ | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000006].answer_en` | Each trip sets the age under which children travel free, and it is shown on the trip page. | تحدد كل رحلة السن الذي يسافر تحته الطفل مجانًا، ويظهر في صفحة الرحلة. | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000007].question_en` | Where does the trip leave from? | من أين تتحرك الرحلة؟ | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000007].answer_en` | Each trip lists its pickup points and times, and you choose the one that suits you when booking. | تعرض كل رحلة نقاط التحرك ومواعيدها، وتختار النقطة الأنسب لك أثناء الحجز. | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000020].question_en` | Where can I find details of day use? | أين أجد تفاصيل داي يوز؟ | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000020].answer_en` | Each trip page lists its itinerary, prices, dates and inclusions. This DEMO data is illustrative and booking requests cannot be saved. | في صفحة كل رحلة تجد البرنامج والسعر والمواعيد وما يشمله السعر. هذه بيانات DEMO توضيحية ولا يمكن حفظ طلب حجز. | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000030].question_en` | Where can I find details of yachts and boats? | أين أجد تفاصيل يخوت ولانشات؟ | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000030].answer_en` | Each trip page lists its itinerary, prices, dates and inclusions. This DEMO data is illustrative and booking requests cannot be saved. | في صفحة كل رحلة تجد البرنامج والسعر والمواعيد وما يشمله السعر. هذه بيانات DEMO توضيحية ولا يمكن حفظ طلب حجز. | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000040].question_en` | Where can I find details of stay packages? | أين أجد تفاصيل باقات إقامة؟ | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000040].answer_en` | Each trip page lists its itinerary, prices, dates and inclusions. This DEMO data is illustrative and booking requests cannot be saved. | في صفحة كل رحلة تجد البرنامج والسعر والمواعيد وما يشمله السعر. هذه بيانات DEMO توضيحية ولا يمكن حفظ طلب حجز. | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000050].question_en` | Where can I find details of egypt sightseeing? | أين أجد تفاصيل معالم مصر؟ | language | [ ] |
| `faqs[b7000000-0000-4000-8000-000000000050].answer_en` | Each trip page lists its itinerary, prices, dates and inclusions. This DEMO data is illustrative and booking requests cannot be saved. | في صفحة كل رحلة تجد البرنامج والسعر والمواعيد وما يشمله السعر. هذه بيانات DEMO توضيحية ولا يمكن حفظ طلب حجز. | language | [ ] |

## Content pages (`content_pages`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `content_pages[home].title_en` | Home | الرئيسية | language | [ ] |
| `content_pages[home].seo_title_en` | Travel with Abdallah \| Trips inside Egypt | سافر مع عبدالله \| رحلات داخل مصر | language | [ ] |
| `content_pages[home].seo_description_en` | Day-use trips, yacht trips, resort packages and sightseeing days inside Egypt. | رحلات داي يوز ويخوت وباقات إقامة ورحلات معالم داخل مصر. | language | [ ] |
| `content_pages[about].title_en` | About Abdallah | عن عبدالله | language | [ ] |
| `content_pages[about].seo_title_en` | About Abdallah | عن عبدالله | language | [ ] |
| `content_pages[about].seo_description_en` | Learn the story behind Travel with Abdallah. | تعرف على قصة سافر مع عبدالله. | language | [ ] |
| `content_pages[groups].title_en` | Group and corporate trips | رحلات جماعية وشركات | language | [ ] |
| `content_pages[groups].seo_title_en` | Group and Corporate Trips | رحلات جماعية وشركات | language | [ ] |
| `content_pages[groups].seo_description_en` | Trips for companies, schools, universities and families. | رحلات للشركات والمدارس والجامعات والعائلات. | language | [ ] |
| `content_pages[contact].title_en` | Contact us | تواصل معنا | language | [ ] |
| `content_pages[contact].seo_title_en` | Contact Us | تواصل معنا | language | [ ] |
| `content_pages[contact].seo_description_en` | Reach us on WhatsApp, by phone or with the message form. | تواصل معنا عبر واتساب أو التليفون أو نموذج الرسالة. | language | [ ] |
| `content_pages[policy-cancellation].title_en` | Cancellation and refund policy | سياسة الإلغاء والاسترجاع | language | [ ] |
| `content_pages[policy-cancellation].seo_title_en` | Cancellation and Refund Policy | سياسة الإلغاء والاسترجاع | language | [ ] |
| `content_pages[policy-privacy].title_en` | Privacy policy | سياسة الخصوصية | language | [ ] |
| `content_pages[policy-privacy].seo_title_en` | Privacy Policy | سياسة الخصوصية | language | [ ] |
| `content_pages[policy-terms].title_en` | Terms and conditions | الشروط والأحكام | language | [ ] |
| `content_pages[policy-terms].seo_title_en` | Terms and Conditions | الشروط والأحكام | language | [ ] |

## Content sections (`content_sections`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `content_sections[hero].eyebrow_en` | Egypt, at your own pace | رحلات مصرية، بإيقاعك | language | [ ] |
| `content_sections[hero].title_en` | Your invitation to discover Egypt | مساحتك الأقرب لاكتشاف مصر | language | [ ] |
| `content_sections[hero].body_en` | Day-use trips, yacht days, stay packages and sightseeing tours, organised calmly with clear prices. | رحلات داي يوز ويخوت وباقات إقامة ومعالم، منظمة بهدوء وبأسعار واضحة. | language | [ ] |
| `content_sections[hero].cta_label_en` | Browse trips | تصفح الرحلات | language | [ ] |
| `content_sections[why-us].eyebrow_en` | Why us | لماذا نحن | language | [ ] |
| `content_sections[why-us].title_en` | Why travel with Abdallah | لماذا تسافر مع عبدالله | language | [ ] |
| `content_sections[groups-teaser].title_en` | A trip for your group? | رحلة لمجموعتك؟ | language | [ ] |
| `content_sections[groups-teaser].body_en` | We organise trips for companies, schools, universities and families. | نجهز رحلات للشركات والمدارس والجامعات والعائلات. | language | [ ] |
| `content_sections[groups-teaser].cta_label_en` | Request a quote | اطلب عرض سعر | language | [ ] |
| `content_sections[story].title_en` | Our story | قصتنا | language | [ ] |
| `content_sections[story].body_en` | Travel with Abdallah is a new domestic travel project in Egypt. Here we explore possibilities for a different kind of day, between nature, the sea and Egypt’s landmarks.<br><br>The owner will add Abdallah’s personal story and portrait before launch; we do not invent a company history or traveller numbers. | سافر مع عبدالله مشروع رحلات داخلية ناشئ في مصر. نعرض هنا خيارات ليوم مختلف بين الطبيعة والبحر ومعالم مصر.<br><br>قصة عبدالله الشخصية وصورته سيضيفهما صاحب المشروع بنفسه قبل الإطلاق؛ لا نختلق تاريخًا أو أعداد مسافرين. | language | [ ] |
| `content_sections[benefits].title_en` | Group booking | الحجز الجماعي | language | [ ] |
| `content_sections[benefits].body_en` | We prepare a programme and a price that fit the size of your group. | نجهز برنامجًا وسعرًا مناسبين لحجم مجموعتك. | language | [ ] |
| `content_sections[benefits].cta_label_en` | Get in touch | تواصل معنا | language | [ ] |
| `content_sections[intro].title_en` | We would love to hear from you | يسعدنا سماعك | language | [ ] |
| `content_sections[intro].body_en` | Have a question or a trip in mind? Official contact channels will appear here when the owner adds them. In DEMO mode, the form does not send or save requests; with the service configured, inquiries reach the team for follow-up. | لديك سؤال أو فكرة لرحلة؟ ستظهر قنوات التواصل الرسمية هنا عندما يضيفها المالك. في وضع DEMO لا يُرسل النموذج طلبك ولا يحفظه؛ عند تهيئة الخدمة يصل الطلب للفريق للمتابعة. | language | [ ] |
| `content_sections[body].body_en` | This is an unpublished demo draft. The owner writes the final text and has it reviewed legally before this page is published. | هذه مسودة تجريبية غير منشورة. يكتب صاحب الشركة النص النهائي ويراجعه قانونيًا قبل نشر هذه الصفحة. | language, legal (policy draft) | [ ] |
| `content_sections[body].body_en` | This is an unpublished demo draft. The owner writes the final text and has it reviewed legally before this page is published. | هذه مسودة تجريبية غير منشورة. يكتب صاحب الشركة النص النهائي ويراجعه قانونيًا قبل نشر هذه الصفحة. | language, legal (policy draft) | [ ] |
| `content_sections[body].body_en` | This is an unpublished demo draft. The owner writes the final text and has it reviewed legally before this page is published. | هذه مسودة تجريبية غير منشورة. يكتب صاحب الشركة النص النهائي ويراجعه قانونيًا قبل نشر هذه الصفحة. | language, legal (policy draft) | [ ] |
| `content_sections[upcoming].title_en` | On the horizon | قريبًا على الطريق | language | [ ] |
| `content_sections[types].title_en` | Find your kind of escape | اختر إيقاع رحلتك | language | [ ] |
| `content_sections[destinations].title_en` | Between sand and sea | بين الرمل والبحر | language | [ ] |
| `content_sections[reviews].title_en` | Stories from our travellers | أصوات من رحلاتنا | language | [ ] |
| `content_sections[journal].title_en` | The travel journal | دفتر الرحلات | language | [ ] |
| `content_sections[values].title_en` | What matters on a journey | ما يهمنا في الرحلة | language | [ ] |
| `content_sections[photos].title_en` | Inspiration for the next journey | إلهام للرحلة القادمة | language | [ ] |
| `content_sections[photos].body_en` | Visual references only, until original trip photographs are supplied. | صور مرجعية فقط لحين إضافة صور رحلاتنا الأصلية. | language | [ ] |

## Content items (`content_items`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `content_items[b4000000-0000-4000-8000-000000000001].title_en` | Clear prices before you book | أسعار واضحة قبل الحجز | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000001].body_en` | You see the adult, child and add-on prices before you send a request. | ترى سعر البالغ والطفل والإضافات قبل إرسال الطلب. | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000002].title_en` | Choose your pickup point | اختر مكان التحرك | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000002].body_en` | Pickup points in Cairo, Giza and Fayoum, depending on the trip. | نقاط تحرك في القاهرة والجيزة والفيوم حسب الرحلة. | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000003].title_en` | Details before decisions | تفاصيل قبل القرار | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000003].body_en` | Browse the itinerary, dates and prices before choosing your trip. Booking requests cannot be saved in DEMO mode. | تصفح البرنامج والمواعيد والأسعار قبل اختيار رحلتك. في وضع DEMO لا يمكن حفظ طلب حجز. | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000004].title_en` | In Arabic and English | بالعربية والإنجليزية | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000004].body_en` | The site, the booking and the messages are in your language. | الموقع والحجز والرسائل بلغتك. | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000005].title_en` | Companies | شركات | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000005].body_en` | Trips for teams and company events. | رحلات لفرق العمل والمناسبات. | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000006].title_en` | Schools and universities | مدارس وجامعات | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000006].body_en` | Educational and fun trips for students. | رحلات تعليمية وترفيهية للطلاب. | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000007].title_en` | Families | عائلات | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000007].body_en` | Comfortable trips for larger families. | رحلات مريحة للعائلات الكبيرة. | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000008].title_en` | Clarity in the details | وضوح التفاصيل | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000008].body_en` | We explain each itinerary, its price and what is included. | نوضح البرنامج والسعر وما يشمله كل اختيار. | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000009].title_en` | Room to discover | مساحة للاكتشاف | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000009].body_en` | Choices between nature, the sea and Egypt’s landmarks, shaped around your time. | اختيارات بين الطبيعة والبحر ومعالم مصر، بحسب وقتك. | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000010].title_en` | Honest information | معلومات صادقة | language | [ ] |
| `content_items[b4000000-0000-4000-8000-000000000010].body_en` | We distinguish illustrative images and sample data from real content. | نميّز الصور التوضيحية والبيانات التجريبية عن المحتوى الفعلي. | language | [ ] |

## Navigation (`navigation_items`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `navigation_items[b5000000-0000-4000-8000-000000000001].label_en` | Trips | الرحلات | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000002].label_en` | Offers | العروض | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000003].label_en` | Group trips | رحلات جماعية | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000004].label_en` | Travel guide | دليل السفر | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000005].label_en` | About us | من نحن | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000006].label_en` | Trips | الرحلات | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000007].label_en` | Offers | العروض | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000008].label_en` | Group trips | رحلات جماعية | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000009].label_en` | Travel guide | دليل السفر | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000010].label_en` | FAQ | الأسئلة الشائعة | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000011].label_en` | Contact us | تواصل معنا | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000012].label_en` | Cancellation and refund policy | سياسة الإلغاء والاسترجاع | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000013].label_en` | Privacy policy | سياسة الخصوصية | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000014].label_en` | Terms and conditions | الشروط والأحكام | language | [ ] |
| `navigation_items[b5000000-0000-4000-8000-000000000015].label_en` | Destinations | الوجهات | language | [ ] |

## Message templates (`message_templates`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `message_templates[whatsapp.booking_request].label_en` | Booking request from the customer | طلب حجز من العميل | language, tone (customer-facing) | [ ] |
| `message_templates[whatsapp.booking_request].body_en` | Hello, I'd like to book:<br>Trip: {trip_name}<br>Date: {date}<br>Pickup: {pickup}<br>Guests: {adults} adults + {children} children<br>Total: EGP {total}<br>Request number: {ref} | أهلاً، عايز أحجز:<br>الرحلة: {trip_name}<br>الموعد: {date}<br>التحرك من: {pickup}<br>العدد: {adults} بالغ + {children} طفل<br>الإجمالي: {total} جنيه<br>رقم الطلب: {ref} | language, tone (customer-facing) | [ ] |
| `message_templates[whatsapp.booking_confirmed].label_en` | Booking confirmation to the customer | تأكيد الحجز للعميل | language, tone (customer-facing) | [ ] |
| `message_templates[whatsapp.booking_confirmed].body_en` | Hello {customer_name}, your booking for {trip_name} on {date} is confirmed. Booking number: {ref}. We wish you a great trip. | أهلاً {customer_name}، تم تأكيد حجزك في {trip_name} يوم {date}. رقم الحجز: {ref}. نتمنى لك رحلة سعيدة. | language, tone (customer-facing) | [ ] |
| `message_templates[whatsapp.payment_instructions].label_en` | Deposit payment instructions | طريقة دفع العربون | language, tone (customer-facing) | [ ] |
| `message_templates[whatsapp.payment_instructions].body_en` | Hello {customer_name}, seats are available on {trip_name} on {date}. To confirm your booking please pay the EGP {deposit_amount} deposit within {hold_hours} hours. {payment_details} Booking number: {ref} | أهلاً {customer_name}، الأماكن متاحة في {trip_name} يوم {date}. لتأكيد الحجز برجاء دفع العربون {deposit_amount} جنيه خلال {hold_hours} ساعة. {payment_details} رقم الحجز: {ref} | language, tone (customer-facing) | [ ] |
| `message_templates[whatsapp.trip_reminder].label_en` | Reminder before the trip | تذكير قبل الرحلة | language, tone (customer-facing) | [ ] |
| `message_templates[whatsapp.trip_reminder].body_en` | Hello {customer_name}, a reminder about {trip_name} on {date}. We leave from {pickup} at {pickup_time}. Booking number: {ref} | أهلاً {customer_name}، تذكير برحلة {trip_name} يوم {date}. التحرك من {pickup} الساعة {pickup_time}. رقم الحجز: {ref} | language, tone (customer-facing) | [ ] |
| `message_templates[whatsapp.review_request].label_en` | Review request after the trip | طلب تقييم بعد الرحلة | language, tone (customer-facing) | [ ] |
| `message_templates[whatsapp.review_request].body_en` | Hello {customer_name}, we hope you enjoyed {trip_name}. We would love to hear what you thought. | أهلاً {customer_name}، نتمنى أن تكون استمتعت برحلة {trip_name}. يسعدنا أن تشاركنا رأيك. | language, tone (customer-facing) | [ ] |
| `message_templates[email.booking_received_customer].label_en` | Booking request received by customer | استلام طلب الحجز للعميل | language, tone (customer-facing) | [ ] |
| `message_templates[email.booking_received_customer].body_en` | Hello {customer_name}, we received request {ref} for {trip_name} on {date}. The total is EGP {total}, with a requested deposit of EGP {deposit}. | مرحبًا {customer_name}، استلمنا طلبك {ref} لرحلة {trip_name} يوم {date}. الإجمالي {total} جنيه والعربون المقترح {deposit} جنيه. | language, tone (customer-facing) | [ ] |
| `message_templates[email.booking_new_admin].label_en` | New booking for the team | حجز جديد للإدارة | language, tone (customer-facing) | [ ] |
| `message_templates[email.booking_new_admin].body_en` | New request {ref} for {trip_name} on {date}, departing from {pickup}. Customer: {customer_name}; phone: {phone}; email: {email}. Travellers: {adults} adults, {children} children, {free_children} free children. Total: EGP {total}; source: {source}. | طلب جديد {ref} للرحلة {trip_name} بتاريخ {date}، من {pickup}. العميل {customer_name}، الهاتف {phone}، البريد {email}. المسافرون: {adults} بالغ و{children} طفل و{free_children} طفل مجاني. الإجمالي {total} جنيه، المصدر {source}. | language, tone (customer-facing) | [ ] |
| `message_templates[email.inquiry_new_admin].label_en` | New inquiry for the team | طلب تواصل جديد للإدارة | language, tone (customer-facing) | [ ] |
| `message_templates[email.inquiry_new_admin].body_en` | New {kind} request from {name}; phone: {phone}; email: {email}; organisation: {organization}; group size: {people}; preferred date: {date}. Message: {message} | طلب {kind} جديد من {name}، الهاتف {phone}، البريد {email}، الجهة {organization}، العدد {people}، التاريخ {date}. الرسالة: {message} | language, tone (customer-facing) | [ ] |
| `message_templates[whatsapp.booking_cancelled].label_en` | Booking cancellation to the customer | إلغاء الحجز للعميل | language, tone (customer-facing) | [ ] |
| `message_templates[whatsapp.booking_cancelled].body_en` | Hello {customer_name}, your booking for {trip_name} on {date} has been cancelled. Booking number: {ref}. If you need any help, please get in touch. | أهلاً {customer_name}، تم إلغاء حجز {trip_name} يوم {date}. رقم الحجز: {ref}. لو محتاج مساعدة، كلمنا في أي وقت. | language, tone (customer-facing) | [ ] |
| `message_templates[email.booking_status_awaiting_payment].label_en` | Booking payment details for the customer | بيانات دفع الحجز للعميل | language, tone (customer-facing) | [ ] |
| `message_templates[email.booking_status_awaiting_payment].body_en` | Hello {customer_name}, seats are available for {trip_name} on {date}. To confirm booking {ref}, please pay the EGP {deposit_amount} deposit within {hold_hours} hours.<br>Payment details:<br>{payment_details}<br>Track your booking: {tracking_url} | أهلاً {customer_name}، الأماكن متاحة لرحلة {trip_name} يوم {date}. لتأكيد حجزك {ref}، برجاء دفع العربون {deposit_amount} جنيه خلال {hold_hours} ساعة.<br>بيانات الدفع:<br>{payment_details}<br>تابع حجزك: {tracking_url} | language, tone (customer-facing) | [ ] |
| `message_templates[email.booking_status_confirmed].label_en` | Booking confirmation for the customer | تأكيد الحجز للعميل | language, tone (customer-facing) | [ ] |
| `message_templates[email.booking_status_confirmed].body_en` | Hello {customer_name}, booking {ref} for {trip_name} on {date} is confirmed. Pickup is from {pickup} at {pickup_time}.<br>Track your booking: {tracking_url} | أهلاً {customer_name}، تم تأكيد حجزك {ref} لرحلة {trip_name} يوم {date}. التحرك من {pickup} الساعة {pickup_time}.<br>تابع حجزك: {tracking_url} | language, tone (customer-facing) | [ ] |
| `message_templates[email.booking_status_cancelled].label_en` | Booking cancellation for the customer | إلغاء الحجز للعميل | language, tone (customer-facing) | [ ] |
| `message_templates[email.booking_status_cancelled].body_en` | Hello {customer_name}, booking {ref} for {trip_name} on {date} has been cancelled. If you need any help, please get in touch.<br>View the booking status: {tracking_url} | أهلاً {customer_name}، تم إلغاء حجزك {ref} لرحلة {trip_name} يوم {date}. لو محتاج مساعدة، كلمنا في أي وقت.<br>تابع حالة الحجز: {tracking_url} | language, tone (customer-facing) | [ ] |

## Site settings (labels, help text, default values) (`site_settings`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `site_settings[branding.site_name].value_en` | Travel with Abdallah | سافر مع عبدالله | language | [ ] |
| `site_settings[branding.site_name].label_en` | Site name | اسم الموقع | language | [ ] |
| `site_settings[branding.site_name].help_en` | The name shown in the header, footer and browser title. | الاسم الذي يظهر في الهيدر والفوتر وعنوان المتصفح. | language | [ ] |
| `site_settings[branding.tagline].value_en` | Discover with Abdallah | اكتشف مع عبدالله | language | [ ] |
| `site_settings[branding.tagline].label_en` | Tagline | الشعار النصي | language | [ ] |
| `site_settings[branding.tagline].help_en` | A short line shown next to the name. | جملة قصيرة تظهر بجوار الاسم. | language | [ ] |
| `site_settings[branding.logo_icon].label_en` | Logo icon | رمز الشعار | language | [ ] |
| `site_settings[branding.logo_icon].help_en` | The sailboat image used in the header and footer. | صورة الشراع المستخدمة في الهيدر والفوتر. | language | [ ] |
| `site_settings[branding.logo_wordmark].label_en` | Logo wordmark | الشعار المكتوب | language | [ ] |
| `site_settings[branding.logo_wordmark].help_en` | The logo version that contains the name. | نسخة الشعار التي تحتوي على الاسم. | language | [ ] |
| `site_settings[branding.logo_light].label_en` | Light logo | الشعار الأبيض | language | [ ] |
| `site_settings[branding.logo_light].help_en` | A white version for dark backgrounds. | نسخة بيضاء للخلفيات الداكنة. | language | [ ] |
| `site_settings[branding.default_share_image].label_en` | Default share image | صورة المشاركة الافتراضية | language | [ ] |
| `site_settings[branding.default_share_image].help_en` | The image shown when a link without its own image is shared. | الصورة التي تظهر عند مشاركة رابط لا توجد له صورة خاصة. | language | [ ] |
| `site_settings[contact.whatsapp_number].label_en` | WhatsApp number | رقم الواتساب | language | [ ] |
| `site_settings[contact.whatsapp_number].help_en` | International format, digits only: country code 20 followed by the number without the leading zero. Leave empty until the number is ready. | بالصيغة الدولية بأرقام فقط، مثل 20 متبوعًا بالرقم بدون صفر البداية. اتركه فارغًا حتى يجهز الرقم. | language | [ ] |
| `site_settings[contact.phone].label_en` | Phone number | رقم التليفون | language | [ ] |
| `site_settings[contact.phone].help_en` | The phone number shown on the contact page. | رقم الاتصال الذي يظهر في صفحة التواصل. | language | [ ] |
| `site_settings[contact.email].label_en` | Contact email | إيميل التواصل | language | [ ] |
| `site_settings[contact.email].help_en` | The email address shown to customers. | الإيميل الذي يظهر للعملاء. | language | [ ] |
| `site_settings[contact.address].label_en` | Address | العنوان | language | [ ] |
| `site_settings[contact.address].help_en` | The office address, if there is one. | عنوان المكتب إن وجد. | language | [ ] |
| `site_settings[social.facebook_url].label_en` | Facebook link | رابط فيسبوك | language | [ ] |
| `site_settings[social.facebook_url].help_en` | The full link to the Facebook page, starting with https. | رابط صفحة الفيسبوك الكامل يبدأ بـ https. | language | [ ] |
| `site_settings[social.instagram_url].label_en` | Instagram link | رابط إنستجرام | language | [ ] |
| `site_settings[social.instagram_url].help_en` | The full link to the Instagram account, starting with https. | رابط حساب إنستجرام الكامل يبدأ بـ https. | language | [ ] |
| `site_settings[booking.deposit_percent].label_en` | Default deposit (%) | نسبة العربون الافتراضية (٪) | language | [ ] |
| `site_settings[booking.deposit_percent].help_en` | Deposit as a percentage of the booking total. Each trip can override it. Suggested value: 25. | نسبة العربون من إجمالي الحجز. يمكن تغييرها لكل رحلة على حدة. القيمة المقترحة 25. | language | [ ] |
| `site_settings[booking.seat_hold_hours].label_en` | Seat hold time (hours) | مدة حجز الأماكن (ساعات) | language | [ ] |
| `site_settings[booking.seat_hold_hours].help_en` | How long seats are held before the deposit is paid. Suggested value: 24. | المدة التي تُحجز فيها الأماكن مؤقتًا قبل دفع العربون. القيمة المقترحة 24. | language | [ ] |
| `site_settings[booking.low_seats_threshold].label_en` | Low-seats warning threshold | حد تنبيه آخر الأماكن | language | [ ] |
| `site_settings[booking.low_seats_threshold].help_en` | A last-seats warning appears when fewer seats than this remain. | عندما تقل الأماكن المتبقية عن هذا العدد يظهر تنبيه آخر الأماكن. | language | [ ] |
| `site_settings[booking.max_requests_per_phone_per_day].label_en` | Max requests per phone per day | أقصى عدد طلبات يوميًا لكل رقم | language | [ ] |
| `site_settings[booking.max_requests_per_phone_per_day].help_en` | Protection against fake requests. Applied in the booking step. | حماية من الطلبات المزيفة. تُطبَّق في خطوة الحجز. | language | [ ] |
| `site_settings[announcement.enabled].label_en` | Show announcement bar | إظهار شريط الإعلان | language | [ ] |
| `site_settings[announcement.enabled].help_en` | When on, the bar appears at the top of every page. | يظهر الشريط أعلى كل الصفحات عند التفعيل. | language | [ ] |
| `site_settings[announcement.text].label_en` | Announcement text | نص الإعلان | language | [ ] |
| `site_settings[announcement.text].help_en` | A short sentence, for example a discount on Fayoum trips this month. | جملة قصيرة، مثل خصم على رحلات الفيوم هذا الشهر. | language | [ ] |
| `site_settings[announcement.link_url].label_en` | Announcement link | رابط الإعلان | language | [ ] |
| `site_settings[announcement.link_url].help_en` | An optional link opened when the announcement is clicked. | رابط اختياري عند الضغط على الإعلان. | language | [ ] |
| `site_settings[features.show_reviews].label_en` | Show customer reviews | إظهار آراء العملاء | language | [ ] |
| `site_settings[features.show_reviews].help_en` | Hide or show the reviews section on the site. | إخفاء أو إظهار قسم الآراء في الموقع. | language | [ ] |
| `site_settings[features.show_blog].label_en` | Show travel guide | إظهار دليل السفر | language | [ ] |
| `site_settings[features.show_blog].help_en` | Hide or show the articles and their links. | إخفاء أو إظهار المقالات وروابطها. | language | [ ] |
| `site_settings[features.show_offers].label_en` | Show offers | إظهار العروض | language | [ ] |
| `site_settings[features.show_offers].help_en` | Hide or show the offers page and its links. | إخفاء أو إظهار صفحة العروض وروابطها. | language | [ ] |
| `site_settings[features.show_whatsapp_button].label_en` | Show floating WhatsApp button | إظهار زر الواتساب العائم | language | [ ] |
| `site_settings[features.show_whatsapp_button].help_en` | The button only appears once a WhatsApp number is set. | لا يظهر الزر فعليًا إلا بعد إدخال رقم الواتساب. | language | [ ] |
| `site_settings[features.show_group_inquiries].label_en` | Show group trip requests | إظهار طلبات الرحلات الجماعية | language | [ ] |
| `site_settings[features.show_group_inquiries].help_en` | Hide or show the group trips page and request form. | إخفاء أو إظهار صفحة وطلبات الرحلات الجماعية. | language | [ ] |
| `site_settings[payment.instapay_handle].label_en` | InstaPay handle | حساب إنستاباي | language | [ ] |
| `site_settings[payment.instapay_handle].help_en` | Sent to the customer after the booking is confirmed. Not shown to visitors. | يُرسل للعميل بعد تأكيد الحجز. لا يظهر للزوار. | language | [ ] |
| `site_settings[payment.wallet_number].label_en` | Wallet number | رقم المحفظة | language | [ ] |
| `site_settings[payment.wallet_number].help_en` | The e-wallet number used to receive deposits. | رقم المحفظة الإلكترونية لاستلام العربون. | language | [ ] |
| `site_settings[payment.account_holder_name].label_en` | Account holder name | اسم صاحب الحساب | language | [ ] |
| `site_settings[payment.account_holder_name].help_en` | The clear name the customer checks before transferring. | الاسم الواضح الذي يتأكد منه العميل قبل التحويل. | language | [ ] |
| `site_settings[payment.instructions].label_en` | Payment instructions | تعليمات الدفع | language | [ ] |
| `site_settings[payment.instructions].help_en` | Text added to the payment-method message. | نص يُضاف لرسالة طريقة الدفع. | language | [ ] |
| `site_settings[notifications.admin_email].label_en` | Request notification email | إيميل استقبال الطلبات | language | [ ] |
| `site_settings[notifications.admin_email].help_en` | Receives a notice for every new booking request. | يصله إشعار مع كل طلب حجز جديد. | language | [ ] |
| `site_settings[seo.default_title].value_en` | Travel with Abdallah \| Trips inside Egypt | سافر مع عبدالله \| رحلات داخل مصر | language | [ ] |
| `site_settings[seo.default_title].label_en` | Default search title | العنوان الافتراضي لمحركات البحث | language | [ ] |
| `site_settings[seo.default_title].help_en` | Used when a page has no title of its own. | يُستخدم عندما لا يكون للصفحة عنوان خاص. | language | [ ] |
| `site_settings[seo.default_description].value_en` | Day-use trips, yacht trips, resort packages and sightseeing days inside Egypt. | رحلات داي يوز ويخوت وباقات إقامة ورحلات معالم داخل مصر. | language | [ ] |
| `site_settings[seo.default_description].label_en` | Default search description | الوصف الافتراضي لمحركات البحث | language | [ ] |
| `site_settings[seo.default_description].help_en` | Used when a page has no description of its own. | يُستخدم عندما لا يكون للصفحة وصف خاص. | language | [ ] |
| `site_settings[ui_copy.common.skip_to_content].label_en` | Skip-to-content link | رابط تخطي المحتوى | language | [ ] |
| `site_settings[ui_copy.common.skip_to_content].help_en` | Plain interface text without HTML or braces. Leave both languages empty to use the default app translation. | نص واجهة عادي بدون HTML أو أقواس. اترك اللغتين فارغتين لاستخدام ترجمة التطبيق الافتراضية. | language | [ ] |
| `site_settings[ui_copy.common.main_navigation].label_en` | Main navigation label | وصف القائمة الرئيسية | language | [ ] |
| `site_settings[ui_copy.common.main_navigation].help_en` | Plain interface text without HTML or braces. Leave both languages empty to use the default app translation. | نص واجهة عادي بدون HTML أو أقواس. اترك اللغتين فارغتين لاستخدام ترجمة التطبيق الافتراضية. | language | [ ] |
| `site_settings[ui_copy.common.language_switch_label].label_en` | Language switch label | وصف تبديل اللغة | language | [ ] |
| `site_settings[ui_copy.common.language_switch_label].help_en` | Plain interface text without HTML or braces. Leave both languages empty to use the default app translation. | نص واجهة عادي بدون HTML أو أقواس. اترك اللغتين فارغتين لاستخدام ترجمة التطبيق الافتراضية. | language | [ ] |
| `site_settings[ui_copy.common.back_home].label_en` | Back-home button | زر العودة للرئيسية | language | [ ] |
| `site_settings[ui_copy.common.back_home].help_en` | Plain interface text without HTML or braces. Leave both languages empty to use the default app translation. | نص واجهة عادي بدون HTML أو أقواس. اترك اللغتين فارغتين لاستخدام ترجمة التطبيق الافتراضية. | language | [ ] |
| `site_settings[ui_copy.not_found.title].label_en` | Not-found title | عنوان الصفحة غير الموجودة | language | [ ] |
| `site_settings[ui_copy.not_found.title].help_en` | Plain interface text without HTML or braces. Leave both languages empty to use the default app translation. | نص واجهة عادي بدون HTML أو أقواس. اترك اللغتين فارغتين لاستخدام ترجمة التطبيق الافتراضية. | language | [ ] |
| `site_settings[ui_copy.not_found.body].label_en` | Not-found message | رسالة الصفحة غير الموجودة | language | [ ] |
| `site_settings[ui_copy.not_found.body].help_en` | Plain interface text without HTML or braces. Leave both languages empty to use the default app translation. | نص واجهة عادي بدون HTML أو أقواس. اترك اللغتين فارغتين لاستخدام ترجمة التطبيق الافتراضية. | language | [ ] |
| `site_settings[ui_copy.error.title].label_en` | Error title | عنوان رسالة الخطأ | language | [ ] |
| `site_settings[ui_copy.error.title].help_en` | Plain interface text without HTML or braces. Leave both languages empty to use the default app translation. | نص واجهة عادي بدون HTML أو أقواس. اترك اللغتين فارغتين لاستخدام ترجمة التطبيق الافتراضية. | language | [ ] |
| `site_settings[ui_copy.error.body].label_en` | Error message | نص رسالة الخطأ | language | [ ] |
| `site_settings[ui_copy.error.body].help_en` | Plain interface text without HTML or braces. Leave both languages empty to use the default app translation. | نص واجهة عادي بدون HTML أو أقواس. اترك اللغتين فارغتين لاستخدام ترجمة التطبيق الافتراضية. | language | [ ] |
| `site_settings[ui_copy.error.retry].label_en` | Retry button | زر إعادة المحاولة | language | [ ] |
| `site_settings[ui_copy.error.retry].help_en` | Plain interface text without HTML or braces. Leave both languages empty to use the default app translation. | نص واجهة عادي بدون HTML أو أقواس. اترك اللغتين فارغتين لاستخدام ترجمة التطبيق الافتراضية. | language | [ ] |
| `site_settings[system.demo_data].label_en` | Content is demo data | البيانات الحالية تجريبية | language | [ ] |
| `site_settings[system.demo_data].help_en` | Turn it off once the demo data has been replaced by your real data. | اجعلها مغلقة بعد استبدال البيانات التجريبية ببياناتك الحقيقية. | language | [ ] |
| `site_settings[ui_copy.site.demo].label_en` | Demo preview · Sample prices, dates and seats; illustrative images. Booking is not connected yet. | معاينة تجريبية · الأسعار والمواعيد والسعات أمثلة، والصور توضيحية. الحجز غير متصل بعد. | language | [ ] |
| `site_settings[ui_copy.site.demo].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.unavailable].label_en` | Content is temporarily unavailable. Please try later; sample data is never substituted for live content. | المحتوى غير متاح مؤقتًا. حاول لاحقًا؛ لا نعرض بيانات تجريبية بدل البيانات الحقيقية. | language | [ ] |
| `site_settings[ui_copy.site.unavailable].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.trips].label_en` | Your next journey starts here | رحلتك القادمة تبدأ هنا | language | [ ] |
| `site_settings[ui_copy.site.trips].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.upcoming].label_en` | On the horizon | قريبًا على الطريق | language | [ ] |
| `site_settings[ui_copy.site.upcoming].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.types].label_en` | Find your kind of escape | اختر إيقاع رحلتك | language | [ ] |
| `site_settings[ui_copy.site.types].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.destinations].label_en` | Between sand and sea | بين الرمل والبحر | language | [ ] |
| `site_settings[ui_copy.site.destinations].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.destination].label_en` | Destination | الوجهة | language | [ ] |
| `site_settings[ui_copy.site.destination].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.type].label_en` | Trip style | نوع الرحلة | language | [ ] |
| `site_settings[ui_copy.site.type].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.pickup].label_en` | Pickup point | مكان التحرك | language | [ ] |
| `site_settings[ui_copy.site.pickup].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.date].label_en` | Departure date | موعد الرحلة | language | [ ] |
| `site_settings[ui_copy.site.date].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.all].label_en` | All | الكل | language | [ ] |
| `site_settings[ui_copy.site.all].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.search].label_en` | Find a trip | ابحث عن رحلتك | language | [ ] |
| `site_settings[ui_copy.site.search].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.price].label_en` | Maximum adult price | أقصى سعر للبالغ | language | [ ] |
| `site_settings[ui_copy.site.price].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.duration].label_en` | Duration in days | المدة بالأيام | language | [ ] |
| `site_settings[ui_copy.site.duration].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.sort].label_en` | Sort trips | ترتيب الرحلات | language | [ ] |
| `site_settings[ui_copy.site.sort].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.nearest].label_en` | Next departure | الأقرب موعدًا | language | [ ] |
| `site_settings[ui_copy.site.nearest].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.price_asc].label_en` | Price: low to high | السعر: الأقل أولًا | language | [ ] |
| `site_settings[ui_copy.site.price_asc].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.price_desc].label_en` | Price: high to low | السعر: الأعلى أولًا | language | [ ] |
| `site_settings[ui_copy.site.price_desc].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.popularity].label_en` | Most booked — unavailable without a verified public metric | الأكثر حجزًا — غير متاح دون إحصاء عام موثوق | language | [ ] |
| `site_settings[ui_copy.site.popularity].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.clear].label_en` | Clear filters | مسح الفلاتر | language | [ ] |
| `site_settings[ui_copy.site.clear].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.empty].label_en` | Nothing here just yet. Try different options or check back soon. | لا توجد نتائج هنا الآن. جرّب اختيارات أخرى أو عد لاحقًا. | language | [ ] |
| `site_settings[ui_copy.site.empty].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.details].label_en` | Explore this trip | اكتشف الرحلة | language | [ ] |
| `site_settings[ui_copy.site.details].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.from].label_en` | Adult price for the shown departure | سعر البالغ للموعد المعروض | language | [ ] |
| `site_settings[ui_copy.site.from].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.no_dates].label_en` | No published upcoming departures | لا توجد مواعيد قادمة منشورة | language | [ ] |
| `site_settings[ui_copy.site.no_dates].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.seats].label_en` | Seats remaining | أماكن متبقية | language | [ ] |
| `site_settings[ui_copy.site.seats].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.adult].label_en` | Adult | البالغ | language | [ ] |
| `site_settings[ui_copy.site.adult].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.child].label_en` | Child | الطفل | language | [ ] |
| `site_settings[ui_copy.site.child].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.currency].label_en` | EGP | جنيه | language | [ ] |
| `site_settings[ui_copy.site.currency].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.program].label_en` | The shape of your day | تفاصيل تصنع يومك | language | [ ] |
| `site_settings[ui_copy.site.program].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.includes].label_en` | Included | يشمل السعر | language | [ ] |
| `site_settings[ui_copy.site.includes].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.excludes].label_en` | Not included | لا يشمل | language | [ ] |
| `site_settings[ui_copy.site.excludes].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.bring].label_en` | What to bring | ماذا تحضر معك | language | [ ] |
| `site_settings[ui_copy.site.bring].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.extras].label_en` | Optional extras | إضافات اختيارية | language | [ ] |
| `site_settings[ui_copy.site.extras].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.per_person].label_en` | Per person | للشخص | language | [ ] |
| `site_settings[ui_copy.site.per_person].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.per_group].label_en` | Per group | للمجموعة | language | [ ] |
| `site_settings[ui_copy.site.per_group].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.cancellation].label_en` | Cancellation and refunds | الإلغاء والاسترجاع | language | [ ] |
| `site_settings[ui_copy.site.cancellation].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.reviews].label_en` | Stories from our travellers | أصوات من رحلاتنا | language | [ ] |
| `site_settings[ui_copy.site.reviews].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.no_reviews].label_en` | No genuine, approved reviews have been published yet. This space is reserved for people who have travelled with us. | لم تُنشر تقييمات حقيقية معتمدة بعد. نترك هذه المساحة لآراء أصحاب التجربة. | language | [ ] |
| `site_settings[ui_copy.site.no_reviews].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.related].label_en` | A little more inspiration | قد تعجبك أيضًا | language | [ ] |
| `site_settings[ui_copy.site.related].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.departures].label_en` | Choose your departure | اختر موعدك | language | [ ] |
| `site_settings[ui_copy.site.departures].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.preview_booking].label_en` | Preview your trip selection | معاينة اختيار الرحلة | language | [ ] |
| `site_settings[ui_copy.site.preview_booking].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.booking_note].label_en` | This is an estimate; the final price is recalculated when you send your request. | التقدير إرشادي؛ يُعاد احتساب السعر النهائي عند إرسال الطلب. | language | [ ] |
| `site_settings[ui_copy.site.booking_note].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.close].label_en` | Close | إغلاق | language | [ ] |
| `site_settings[ui_copy.site.close].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.gallery].label_en` | Photo gallery | معرض الصور | language | [ ] |
| `site_settings[ui_copy.site.gallery].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.image_fallback].label_en` | Image currently unavailable | الصورة غير متاحة حاليًا | language | [ ] |
| `site_settings[ui_copy.site.image_fallback].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.missing_photo].label_en` | Original photography to be supplied before launch | مساحة للصورة الأصلية قبل الإطلاق | language | [ ] |
| `site_settings[ui_copy.site.missing_photo].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.illustrative].label_en` | Illustrative images, not photographs of the listed trip or destination. | صور توضيحية، وليست توثيقًا للرحلة أو الوجهة المعروضة. | language | [ ] |
| `site_settings[ui_copy.site.illustrative].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.expand].label_en` | Enlarge photo | تكبير الصورة | language | [ ] |
| `site_settings[ui_copy.site.expand].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.previous_image].label_en` | Previous image | الصورة السابقة | language | [ ] |
| `site_settings[ui_copy.site.previous_image].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.next_image].label_en` | Next image | الصورة التالية | language | [ ] |
| `site_settings[ui_copy.site.next_image].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.image_count].label_en` | Image | الصورة | language | [ ] |
| `site_settings[ui_copy.site.image_count].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.of].label_en` | of | من | language | [ ] |
| `site_settings[ui_copy.site.of].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.thumbnail_image].label_en` | View image | عرض الصورة | language | [ ] |
| `site_settings[ui_copy.site.thumbnail_image].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.best_time].label_en` | When to go | أفضل وقت للزيارة | language | [ ] |
| `site_settings[ui_copy.site.best_time].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.blog].label_en` | The travel journal | دفتر الرحلات | language | [ ] |
| `site_settings[ui_copy.site.blog].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.read].label_en` | Read the story | اقرأ الحكاية | language | [ ] |
| `site_settings[ui_copy.site.read].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.offers].label_en` | A timely escape | فرص لرحلة أجمل | language | [ ] |
| `site_settings[ui_copy.site.offers].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.offer_until].label_en` | Available until | متاح حتى | language | [ ] |
| `site_settings[ui_copy.site.offer_until].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.discount].label_en` | Off | خصم | language | [ ] |
| `site_settings[ui_copy.site.discount].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.about].label_en` | About Abdallah | عن عبدالله | language | [ ] |
| `site_settings[ui_copy.site.about].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.portrait].label_en` | Abdallah’s own portrait will be added before launch; we do not use someone else’s photograph. | صورة عبدالله الأصلية ستضاف هنا قبل الإطلاق؛ لا نستخدم صورة لشخص آخر. | language | [ ] |
| `site_settings[ui_copy.site.portrait].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.groups].label_en` | Better moments, together | لحظات أجمل معًا | language | [ ] |
| `site_settings[ui_copy.site.groups].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.contact].label_en` | Let’s plan a different kind of day | خلّينا نخطط ليوم مختلف | language | [ ] |
| `site_settings[ui_copy.site.contact].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.channels_pending].label_en` | Official contact details are not available yet. You can send a request using the form below. | بيانات التواصل الرسمية لم تُضف بعد. يمكنك إرسال طلب عبر النموذج أدناه. | language | [ ] |
| `site_settings[ui_copy.site.channels_pending].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.faq].label_en` | Before you pack | قبل أن تجهّز حقيبتك | language | [ ] |
| `site_settings[ui_copy.site.faq].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.category].label_en` | Category | التصنيف | language | [ ] |
| `site_settings[ui_copy.site.category].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.faq_search].label_en` | Search questions | ابحث في الأسئلة | language | [ ] |
| `site_settings[ui_copy.site.faq_search].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.policies].label_en` | Policies | السياسات | language | [ ] |
| `site_settings[ui_copy.site.policies].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.unpublished].label_en` | This policy has not been approved or published. No enforceable terms are displayed here. The owner will add the approved policy before booking opens. | هذه السياسة لم تُعتمد أو تُنشر بعد. لا توجد شروط نافذة معروضة هنا. يضيف المالك النص المعتمد قبل تشغيل الحجز. | language | [ ] |
| `site_settings[ui_copy.site.unpublished].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.private_yacht].label_en` | A private day on the water | مساحة بحرية لمجموعتك | language | [ ] |
| `site_settings[ui_copy.site.private_yacht].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.quote].label_en` | Request a quote | اطلب عرض سعر | language | [ ] |
| `site_settings[ui_copy.site.quote].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.form_title].label_en` | Tell us what you have in mind | احكِ لنا عن خطتك | language | [ ] |
| `site_settings[ui_copy.site.form_title].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.form_note].label_en` | Your request will be sent to our team for follow-up; submitting it does not confirm a booking. | سيصل طلبك إلى فريقنا للمتابعة؛ إرسال الطلب لا يؤكد حجزًا. | language | [ ] |
| `site_settings[ui_copy.site.form_note].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.name].label_en` | Name | الاسم | language | [ ] |
| `site_settings[ui_copy.site.name].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.phone].label_en` | Egyptian mobile number | رقم موبايل مصري | language | [ ] |
| `site_settings[ui_copy.site.phone].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.organization].label_en` | Group or organisation (optional) | اسم المجموعة أو المؤسسة (اختياري) | language | [ ] |
| `site_settings[ui_copy.site.organization].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.people].label_en` | Group size | عدد الأفراد | language | [ ] |
| `site_settings[ui_copy.site.people].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.preferred_date].label_en` | Preferred date (optional) | التاريخ المناسب (اختياري) | language | [ ] |
| `site_settings[ui_copy.site.preferred_date].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.message].label_en` | Your message | رسالتك | language | [ ] |
| `site_settings[ui_copy.site.message].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.submit].label_en` | Send request | إرسال الطلب | language | [ ] |
| `site_settings[ui_copy.site.submit].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.form_invalid].label_en` | Check your name, message and Egyptian mobile number (11 digits starting 010, 011, 012 or 015), and the group size where required. | راجع الاسم والرسالة ورقم الموبايل المصري (11 رقمًا يبدأ بـ 010 أو 011 أو 012 أو 015)، وعدد الأفراد إن طُلب. | language | [ ] |
| `site_settings[ui_copy.site.form_invalid].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.form_preview].label_en` | Your request has been recorded for follow-up. | تم تسجيل طلبك وسنتابع معك. | language | [ ] |
| `site_settings[ui_copy.site.form_preview].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.booking_status].label_en` | Booking status | متابعة الحجز | language | [ ] |
| `site_settings[ui_copy.site.booking_status].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.status_note].label_en` | Enter your booking reference and the mobile number used for the request to view its status. | أدخل رقم الحجز ورقم الموبايل المستخدم عند الطلب لعرض الحالة. | language | [ ] |
| `site_settings[ui_copy.site.status_note].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.whatsapp].label_en` | Contact on WhatsApp | تواصل عبر واتساب | language | [ ] |
| `site_settings[ui_copy.site.whatsapp].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.whatsapp_note].label_en` | This is a WhatsApp preview only. The contact number is not configured, and no message or booking request is sent. | هذه معاينة واتساب فقط. رقم التواصل غير مُعدّ ولا يتم إرسال أي رسالة أو طلب حجز. | language | [ ] |
| `site_settings[ui_copy.site.whatsapp_note].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.menu].label_en` | Menu | القائمة | language | [ ] |
| `site_settings[ui_copy.site.menu].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.book].label_en` | Book now | احجز الآن | language | [ ] |
| `site_settings[ui_copy.site.book].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.quick_links].label_en` | A little further | على مهل، اكتشف المزيد | language | [ ] |
| `site_settings[ui_copy.site.quick_links].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.footer_about].label_en` | Journeys within Egypt, with details worth slowing down for. Explore the possibilities and plan your next escape. | رحلات داخل مصر، وتفاصيل تستحق أن تعيشها. اكتشف الخيارات وخطط ليومك القادم. | language | [ ] |
| `site_settings[ui_copy.site.footer_about].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.footer_note].label_en` | Journeys around Egypt · Contact us to plan your trip | رحلات داخل مصر · تواصل معنا لترتيب رحلتك | language | [ ] |
| `site_settings[ui_copy.site.footer_note].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.child_free].label_en` | Below this age: free (years) | أقل من هذا العمر دون رسوم (سنوات) | language | [ ] |
| `site_settings[ui_copy.site.child_free].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.day].label_en` | Day | اليوم | language | [ ] |
| `site_settings[ui_copy.site.day].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.local_pickup].label_en` | Local meeting as described in the trip details; no transport pickup points are published. | التجمع المحلي حسب تفاصيل الرحلة؛ لا توجد نقاط مواصلات منشورة. | language | [ ] |
| `site_settings[ui_copy.site.local_pickup].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.back_trips].label_en` | All trips | كل الرحلات | language | [ ] |
| `site_settings[ui_copy.site.back_trips].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.values].label_en` | What matters on every journey | ما نضعه في كل رحلة | language | [ ] |
| `site_settings[ui_copy.site.values].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.policies_cancellation].label_en` | Cancellation and refund policy | سياسة الإلغاء والاسترجاع | language | [ ] |
| `site_settings[ui_copy.site.policies_cancellation].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.policies_privacy].label_en` | Privacy policy | سياسة الخصوصية | language | [ ] |
| `site_settings[ui_copy.site.policies_privacy].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.policies_terms].label_en` | Terms and conditions | الشروط والأحكام | language | [ ] |
| `site_settings[ui_copy.site.policies_terms].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.track_booking].label_en` | Track your booking | متابعة حجزك | language | [ ] |
| `site_settings[ui_copy.site.track_booking].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |
| `site_settings[ui_copy.site.more_links].label_en` | More | المزيد | language | [ ] |
| `site_settings[ui_copy.site.more_links].help_en` | Editable interface text, without HTML or braces. | نص واجهة قابل للتعديل، بدون HTML أو أقواس. | language | [ ] |

## blog_posts (`blog_posts`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `blog_posts[fayoum-day-trip-notes].title_en` | Fayoum in a day: leave room to slow down | الفيوم في يوم: اترك مساحة للهدوء | language | [ ] |
| `blog_posts[fayoum-day-trip-notes].excerpt_en` | Simple ways to prepare for a day between the lake and the desert. | أفكار بسيطة للاستعداد ليوم بين البحيرة والصحراء. | language | [ ] |
| `blog_posts[fayoum-day-trip-notes].body_en` | Start by checking the itinerary and pickup point, and make room in your bag for water, a hat and comfortable shoes.<br><br>In natural areas, follow the protected area’s rules and leave no litter. Visit details depend on the weather and the approved programme.<br><br>These are editorial preview notes, not a confirmation of an itinerary or a service available to book. | ابدأ بمراجعة برنامج الرحلة ونقطة التحرك، واترك في حقيبتك مساحة للماء وقبعة وحذاء مريح.<br><br>في المناطق الطبيعية، احترم تعليمات المحمية ولا تترك مخلفات. تختلف تفاصيل الزيارة حسب الطقس والبرنامج المعتمد.<br><br>هذه ملاحظات إرشادية للمعاينة، وليست تأكيدًا لبرنامج أو خدمة متاحة للحجز. | language | [ ] |
| `blog_posts[fayoum-day-trip-notes].cover_image_alt_en` | Illustrative dunes, not a photograph of Fayoum | كثبان توضيحية وليست صورة للفيوم | language | [ ] |
| `blog_posts[what-to-pack-for-a-yacht-day].title_en` | Pack light for a day at sea | حقيبة خفيفة ليوم على البحر | language | [ ] |
| `blog_posts[what-to-pack-for-a-yacht-day].excerpt_en` | A towel, sunscreen and a few small details that make the day easier. | منشفة وواقي شمس، وتفاصيل صغيرة تجعل اليوم أسهل. | language | [ ] |
| `blog_posts[what-to-pack-for-a-yacht-day].body_en` | Check what the trip includes before packing. Bring a towel, sunscreen and a change of clothes, and keep your belongings in a water-resistant bag.<br><br>Follow the supervisor’s and crew’s instructions, and check swimming requirements before entering the water. Sea conditions may change the programme.<br><br>The image is illustrative, not the vessel used. Listed trip details are samples pending owner approval. | راجع ما تتضمنه الرحلة قبل تجهيز حقيبتك. خذ منشفة وواقي شمس وملابس للتغيير، واحفظ أغراضك في حقيبة مقاومة للماء.<br><br>اتبع تعليمات المشرف والطاقم، واسأل عن متطلبات السباحة قبل النزول إلى الماء. حالة البحر قد تغير البرنامج.<br><br>الصورة توضيحية وليست لليخت المستخدم. تفاصيل الرحلات المعروضة أمثلة لحين اعتماد المالك. | language | [ ] |
| `blog_posts[what-to-pack-for-a-yacht-day].cover_image_alt_en` | An illustrative yacht, not the trip vessel | يخت توضيحي وليس يخت الرحلة | language | [ ] |

## offers (`offers`)

| Key | English | Arabic source | Flags | Reviewed |
| --- | --- | --- | --- | --- |
| `offers[c2000000-0000-4000-8000-000000000001].label_en` | Sample Fayoum discovery offer | عرض تجريبي لاكتشاف الفيوم | language | [ ] |
