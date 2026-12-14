# دراسة جاهزية Gmail API — تفويض محلي واختبار ذاتي واحد فقط

**التاريخ:** 2026-11-04 بتوقيت القاهرة  
**القرار:** **FEASIBLE WITH CONDITIONS / NOT GO**. أبلغ المالك عن نجاح تفويض محلي جديد وحفظ refresh token تجريبي للنطاق الوحيد `https://www.googleapis.com/auth/gmail.send`. بعد موافقته الصريحة على رسالة خيالية ذاتية واحدة شغّل بنفسه أداة الاختبار الحية، ثم قال «تمام وصلت» في 2026-11-04 نحو 00:18 بتوقيت القاهرة. هذه **إفادة مستخدم بالتسليم** وليست قراءة مستقلة للـInbox أو Gmail API؛ لم تُقدَّم API output IDs ولم يُقَس الوصول خلال دقيقة. العامل والوالد لم يقرآ ملفات الاعتماد الخارجية ولم ينفذا OAuth أو إرسالًا حيًا. لم يتغير runtime أو مزود Resend، ولم تُرفع secrets أو يحدث deploy، ولا يُعد Gmail مزودًا إنتاجيًا جاهزًا.

## ملخص الدليل الحالي

### ما أبلغ المالك أنه أنجزه يدويًا في Google Cloud

- يوجد حساب Gmail مخصص للاختبار وجاهز لاستخدام المالك؛ ظهرت عناوين بريد في صور إعداد Google، ولا تُنسخ هنا ولا تُعد معتمدة للنشر العام تلقائيًا. لم تُقدَّم كلمة مرور أو recovery data في هذا المسار.
- أنشأ المالك Google Cloud project مجانيًا للاختبار وفعّل Gmail API.
- هيّأ OAuth consent كتطبيق External للاختبار، وحدد النطاق الوحيد `https://www.googleapis.com/auth/gmail.send`.
- لقطة الإعداد التي أبلغ عنها المالك تُظهر `gmail.send` بوصفه **Sensitive**؛ هذا لا يغير قرار **NOT GO** ولا يثبت اكتمال verification.
- أضاف المالك حساب Gmail المخصص بصفته test user.
- أنشأ Desktop app client باسم `TravelWithAbdalla Mail Local`، ونزّل installed-client JSON وحفظه يدويًا في المسار الثابت `E:\ZadLoop\TravelWithAbdalla-gmail-oauth-client.json`.
- هذه الخطوات **OWNER-REPORTED**. لم يقرأ العامل أو الوالد محتوى ملف الاعتماد الحقيقي أو ملف refresh token، ولم ينفذا طلب OAuth بعيدًا؛ تشغيل المالك المحلي هو الذي استخدم الأداة وفتح تدفق Google يدويًا.
- أبلغ المالك أن CLI أنهى التدفق بنجاح وأظهر metadata منقحة فقط: `authorized: true`، و`tokenStored: true`، و`scope: "https://www.googleapis.com/auth/gmail.send"`، و`createdAt: "2026-11-03T21:54:20.016Z"`، و`testOnly: true`، مع تأكيد أن no email was sent وأن runtime بقي بلا تغيير. هذا **OWNER-REPORTED CLI output** وليس قراءة مستقلة للملف ولا إثباتًا لتسليم بريد.
- تعرض أحدث لقطات Google حالة Audience: `Publishing status=Testing` و`User type=External` وtest user واحد، مع زر `Publish app` غير منفذ. هذه لقطات مالك وليست فحص API مستقلًا.
- تعرض Branding اسم التطبيق وsupport email وdeveloper contact، بينما homepage وprivacy policy وterms وauthorized domains ظاهرة فارغة وزر الحفظ رمادي. توجد [مسودة خصوصية ونص تمهيدي](<production-privacy-draft.md>) محلية غير معتمدة وغير منشورة؛ ليست public policy URL ولا يجوز إدخالها كأنها منشورة. لا تثبت الحقول الفارغة ولا الزر الرمادي سبب مانع وحيدًا بعينه، ولا يجوز اختراع domain أو logo أو بيانات عامة لتجاوزها.
- تعرض Verification Center العبارة: `Verification is not required since your app is configured with a Testing publishing status.` هذه تخص حالة `Testing` الحالية فقط، ولا تثبت production verification أو انطباق personal-use exception أو جاهزية النشر العام.
- لم يُفعّل billing أو trial أو card، ولم يُشتر دومين، ولم يحدث Publish App أو domain claim. تبقى مدة السبعة أيام المعروفة لمشاريع External في `Testing` قيدًا عامًا؛ لم يُقَس تاريخ انتهاء token الفردي أو صلاحيات تخزينه/ACL استقلاليًا.

### ما نُفذ محليًا في المستودع

- بقي [`authorize-gmail-local.mjs`](<../scripts/authorize-gmail-local.mjs>) بلا تعديل في هذه المهمة؛ وهو أداة Node built-ins فقط، import-safe وقابلة لاختبار I/O و`fetch` وloopback بحقن بدائل وهمية.
- بقيت [`gmail-oauth-local.test.mjs`](<../tests/gmail-oauth-local.test.mjs>) ببيانات fictional فقط؛ لا تقرأ ملف الاعتماد الخارجي، ولا تتصل بـGoogle، ولا تحفظ token حقيقيًا، ولا ترسل بريدًا.
- أُضيف [`send-gmail-self-test.mjs`](<../scripts/send-gmail-self-test.mjs>) كـCLI مستقل import-safe لاختبار محلي ذاتي واحد فقط، مع مسارات وendpoints وscope ثابتة ومن دون packages أو environment أو config جديد.
- أُضيفت [`gmail-self-test.test.mjs`](<../tests/gmail-self-test.test.mjs>) ببيانات fictional وmock `fetch` وmock filesystem وprompt محقون فقط؛ لا تقرأ ملفات حقيقية ولا تتصل بـGoogle ولا ترسل بريدًا.
- الوضع الافتراضي بلا أعلام لكلتا الأداتين هو **offline plan only**. الوضع الافتراضي لأداة الاختبار الذاتي لا يقرأ ملفات، ولا يكتب ledger، ولا يستخدم network أو stdin، ولا يرسل بريدًا.
- `--authorize` يظل مدخل التفويض الحي الوحيد للأداة القديمة، و`--send-self-test` هو المدخل الحي الوحيد للأداة الجديدة. لا توجد أعلام تسمح بتغيير paths أو recipient أو endpoints أو scope أو template أو قراءتها من environment.
- ملف أسرار Supabase الإنتاجي ذي المفاتيح الثلاثة لم يُقرأ ولم يُعدل، ولم تُقرأ `.env*` أو browser cookies.
- في مهمة تنفيذ الأداتين لم تتغير packages أو config أو migrations أو UI أو runtime email integration. هذا التحديث اللاحق يوحّد وثائق الجاهزية فقط؛ runtime ما زال بلا تغيير.
- مزود البريد الحالي Resend وسلوكه الحالي بقيا بلا تغيير.

### المحاولة التاريخية ونتيجة التفويض الحالية

- رفض `iss` كان عيبًا تاريخيًا في النسخة السابقة من callback handler، وقد أُصلح قبل التدفق الجديد بالسماح بـ`iss` الاختياري فقط عند مطابقته حرفيًا لـ`https://accounts.google.com`. لذلك لا يُستخدم الرفض القديم الآن كدليل على غياب token.
- أبلغ المالك أنه بدأ تدفقًا جديدًا وأتمه، وأن CLI أظهر metadata النجاح المنقحة المذكورة أعلاه وأن ملف token حُفظ. لم يقرأ العامل أو الوالد الملف، ولذلك تبقى النتيجة **OWNER-REPORTED** لا تحققًا مستقلًا من محتواه أو صلاحية token حيًا.
- شارك المالك authorization code حقيقيًا بالخطأ في المحادثة أثناء المحاولة الأولى؛ لم يستخدمه العامل أو الوالد أو يعيدا بناءه أو redeem له أو يسجلاه. بدأ المالك تدفقًا جديدًا ناجحًا بدل الاعتماد عليه.
- لم يقرأ العامل أو الوالد client secret أو refresh token أو access token، ولم يستخدما code أو state حقيقيين، ولم ينفذا token refresh أو Gmail request حيًا.
- لم يحدث revoke تلقائي، ولا إدارة grants أو accounts، ولا إعادة تشغيل للتفويض بعد النجاح.
- لا تطلب أداة الاختبار الذاتي `gmail.readonly` أو `gmail.metadata` أو profile أو userinfo أو tokeninfo، ولذلك لا تستطيع التحقق مستقلًا من هوية الحساب. أكد المالك أن الحساب المخصص نفسه سيكون sender وrecipient، ويعيد CLI طلب هذا الإقرار محليًا قبل الشبكة، لكن ذلك ليس profile verification مستقلة.
- بعد موافقة المالك الصريحة على محاولة واحدة، شغّل هو `node scripts/send-gmail-self-test.mjs --send-self-test` محليًا. لم يقدّم output IDs أو response payload، ثم أبلغ «تمام وصلت». تسجل النتيجة **USER-REPORTED DELIVERY** فقط؛ لا يوجد تحقق API مستقل أو قياس Inbox خلال دقيقة.
- لم يُعتمد Gmail في runtime، ولم تُنقل secrets إلى Cloudflare، ولم يحدث deploy. بريد Supabase Auth يظل مسارًا منفصلًا.
- راجع الوالد الوثائق العامة فقط. أكدت وثيقة [OAuth 2.0 for installed apps](https://developers.google.com/identity/protocols/oauth2/native-app?hl=en) نمط Desktop loopback على random port وPKCE، ويحدد [RFC 9207](https://www.rfc-editor.org/rfc/rfc9207) معامل `iss` في استجابات النجاح والخطأ ويفرض مقارنته نصيًا بالـissuer المتوقع عند حضوره.

## عقد الأداة المحلية

### المسارات والثوابت غير القابلة للتخصيص من CLI

| الغرض | القيمة الثابتة |
| --- | --- |
| installed-client input | `E:\ZadLoop\TravelWithAbdalla-gmail-oauth-client.json` |
| refresh-token output | `E:\ZadLoop\TravelWithAbdalla-gmail-oauth-token.json` |
| consent output endpoint | `https://accounts.google.com/o/oauth2/v2/auth` |
| client JSON auth URI allowlist | `https://accounts.google.com/o/oauth2/auth` أو `https://accounts.google.com/o/oauth2/v2/auth` فقط |
| token endpoint | `https://oauth2.googleapis.com/token` فقط |
| scope | `https://www.googleapis.com/auth/gmail.send` فقط |
| callback | `http://127.0.0.1:<ephemeral-port>/oauth/callback` |

الأداة ترفض input symlink أو non-regular file أو ملفًا أكبر من 64 KiB، ثم تفتح descriptor للملف نفسه وتقارن هويته وحجمه قبل القراءة وبعدها لتفشل إذا استُبدل المسار أو تغير الملف أثناء الفحص. وتطلب JSON من نوع `installed` لا `web`، وتتحقق من Google client ID وclient secret والـendpoints وكون redirect declarations هي `http://localhost` فقط. قائمة redirect داخل الملف لا تُستخدم كعنوان callback الفعلي؛ يُحسب callback محلي ثابت الأصل على `127.0.0.1` وport عشوائي يخصصه النظام.

صححت المراجعات اللاحقة تشددًا زائدًا في callback: قد يعيد Google `scope` وكذلك `iss`. القبول الآن ضيق إلى نجاح من 2–4 معاملات: `state+code` ومعهما `scope` اختياري مفرد مطابق تمامًا و`iss` اختياري مفرد مطابق حرفيًا لـ`https://accounts.google.com`. ومسار `access_denied` يقبل 2–3 معاملات: `state+error` و`iss` الاختياري نفسه، ويرفض `scope`. غياب `iss` يبقى مقبولًا للتوافق الخلفي؛ أما حضوره بقيمة أخرى فيُرفض قبل استهلاك النجاح أو الخطأ وقبل أي token request.

### عقد أداة الاختبار الذاتي المحلي الواحد

| الغرض | القيمة الثابتة |
| --- | --- |
| installed-client input | `E:\ZadLoop\TravelWithAbdalla-gmail-oauth-client.json` |
| refresh-token input | `E:\ZadLoop\TravelWithAbdalla-gmail-oauth-token.json` |
| immutable attempt ledger | `E:\ZadLoop\TravelWithAbdalla-gmail-self-test-attempt.json` |
| token refresh endpoint | `https://oauth2.googleapis.com/token` فقط |
| Gmail send endpoint | `https://gmail.googleapis.com/gmail/v1/users/me/messages/send` فقط |
| scope | `https://www.googleapis.com/auth/gmail.send` فقط |
| subject | `TravelWithAbdalla Gmail delivery test` |

- لا توجد recipient أو path أو endpoint أو URL أو template arguments. البريد يكتبه المالك داخل prompt محلي، ولا يمر في command history ولا يُطبع أو يُحفظ.
- يقبل العنوان lowercase ASCII من `gmail.com` فقط، بلا spaces أو CR/LF أو commas أو angle brackets أو display name أو Unicode أو plus tag، ويجب أن يكون `From` و`To` العنوان نفسه حرفيًا.
- يسأل أولًا: `Enter the dedicated Gmail account address (same sender and recipient):`، ثم يطلب تأكيدًا صريحًا بأن هذا هو الحساب نفسه الذي فُوّض وسيُستخدم sender وrecipient، ولا يتابع إلا عند كتابة `SEND ONCE` حرفيًا.
- لا يثبت `gmail.send` هوية الحساب عبر profile query. التأكيد مسؤولية المالك، ولا تدّعي الأداة تحققًا مستقلًا من تطابق الحساب.
- يفحص client وrefresh inputs كملفين regular غير symlink وبحجم لا يتجاوز 64 KiB، ويفحص direct parent غير symlink، ويفتح descriptor ثابتًا ويقارن هوية الملف وحجمه قبل القراءة وبعدها. لا تدّعي الأداة أن mode `0600` يثبت Windows ACL أو encryption.
- يقبل refresh document version `1` فقط، مع `client_id` مطابق لملف client، وscope الدقيق، و`testOnly: true`، وtimestamp صالح لا يزيد مستقبلًا عن خمس دقائق ولا يتجاوز عمره سبعة أيام. حقل `warning` القديم مسموح فقط كنص آمن محدود؛ لا تُقبل حقول إضافية.
- يعمل token refresh POST واحدًا فقط، بلا retries أو redirects، ويقبل غياب `scope` من response لأن التفويض المخزن الدقيق يظل الأساس؛ وإذا ظهر `scope` فيجب أن يساوي `gmail.send` وحده بلا إضافات.
- الرسالة fixed `text/plain; charset=UTF-8` و`Content-Transfer-Encoding: base64` بجسم خيالي ثابت لا يحتوي بيانات عميل أو حجز، ثم تُرسل كـbase64url في `{ "raw": ... }`.
- قبل Gmail POST مباشرة، وبعد refresh والتأكيد، تنشئ الأداة ledger باستخدام `wx` وmode `0600` وتكتب فقط `version: 1` و`reservedAt` و`testOnly: true` و`status: "SEND_ATTEMPT_RESERVED"`، ثم `sync()` وإغلاق. لا يحتوي ledger بريدًا أو token أو headers أو body أو URL أو message ID.
- لا يُحذف ledger ولا يُصفّر ولا يُستبدل بعد أي failure أو timeout أو نتيجة مبهمة. وجوده في أي تشغيل لاحق يوقف العملية قبل قراءة الاعتمادات أو prompt أو token refresh، وعلى المالك عدم حذفه وإعادة المحاولة تلقائيًا.
- إذا فشل write أو sync أو close بعد الإنشاء فلا يحدث Gmail POST ويُترك الملف كما هو. وإذا حدث timeout أو transport error أو redirect أو `5xx` أو malformed success بعد Gmail POST، فالنتيجة غير محسومة ولا توجد إعادة محاولة أو fallback إلى Resend.
- نجاح Gmail API يعني فقط أن API قبل request؛ لا يثبت وصول الرسالة إلى Inbox. بعد المحاولة الوحيدة يفحص المالك Inbox وSent يدويًا، مع الانتباه إلى أن self-message قد يظهر في Sent أو All Mail أو ضمن thread.

### وضع الخطة الافتراضي الآمن

أمر مراجعة أداة الاختبار الذاتي الافتراضي هو:

```powershell
node scripts/send-gmail-self-test.mjs
```

ينتج تقريرًا JSON يصرح بأن الوضع `OFFLINE_PLAN_ONLY` وأنه لم يحدث external file read/write أو network أو prompt أو email. لا يقرأ client أو refresh token ولا ينشئ ledger، ولذلك يصلح للمالك والعامل للتحقق قبل أي خطوة حية. ويبقى أمر أداة التفويض الافتراضي `node scripts/authorize-gmail-local.mjs` offline أيضًا.

الأعلام المجهولة أو المكررة مرفوضة قبل أي file/network/stdin I/O؛ لا يحدث سوى إخراج رمز خطأ آمن إلى `stderr`. لا يوجد fallback إلى live mode.

### الاختبار الذاتي الحي — نُفذ مرة واحدة ولا يُعاد

بعد نجاح التفويض وحفظ token، وافق المالك صراحةً على رسالة خيالية ذاتية واحدة، ثم شغّل محليًا:

```powershell
node scripts/send-gmail-self-test.mjs --send-self-test
```

العامل والوالد لم يشغّلا الأمر. وفق عقد الأداة، كانت المحاولة تتطلب عنوان الحساب داخل terminal وتأكيد `SEND ONCE`، ثم refresh POST واحدًا، ثم إنشاء ledger دائم بـ`wx` قبل Gmail POST واحد بلا retry أو fallback. لم يشارك المالك البريد أو token أو Gmail response IDs أو payloads. بعد التشغيل قال «تمام وصلت»؛ يوثق ذلك **USER-REPORTED DELIVERY** في 2026-11-04، لا تحققًا مستقلًا من API أو Inbox ولا قياسًا زمنيًا خلال دقيقة.

انتهى هذا المسار one-off. لا يُحذف ledger، ولا يُعاد `--send-self-test`، ولا يُعاد `--authorize` لمجرد تكرار الإثبات، ولا يُستخدم fallback إلى Resend. أي تبنٍ إنتاجي لاحق مسار منفصل يحتاج قرار provider وتفويض runtime/secrets/deploy وحسم OAuth production/verification/domain.

## حماية ملف refresh token المحلي

- يجب أن يكون الـparent المباشر `E:\ZadLoop` موجودًا مسبقًا كدليل حقيقي غير symlink؛ الأداة لا تنشئ directories.
- إذا كان `E:\ZadLoop\TravelWithAbdalla-gmail-oauth-token.json` موجودًا، تتوقف الأداة. لا تحذفه ولا تستبدله ولا تنسخه جانبًا تلقائيًا.
- الإنشاء يستخدم `wx` لمنع overwrite في السباق، مع mode `0600` حيث يدعمه النظام، ثم يعيد مقارنة هوية الـparent والملف المنشأ قبل الكتابة وبعدها ويعمل `sync()` قبل الإغلاق.
- `0600` لا يثبت Windows ACL ولا يعني encryption at rest. على المالك مراجعة permissions يدويًا والتأكد أن الوصول محصور بحساب Windows الحالي المناسب.
- لا تعدل الأداة ACL ولا تعمل `chmod` لملف قائم.
- عند خطأ كتابة تلتقطه العملية، تحاول best-effort حذف الملف الجديد فقط إذا أمكن إثبات أنه نفس inode الذي أنشأته؛ وإلا تتركه وتبلغ برمز خطأ عام بلا تسريب. انقطاع العملية أو الطاقة قد يترك ملفًا جزئيًا؛ التشغيل التالي يرفضه كملف قائم ولا يحذفه تلقائيًا، وعلى المالك مراجعته بأمان بدل الإتلاف التلقائي.
- refresh token يظل secret خارج المستودع. لا يُنسخ إلى source أو `.env*` أو المحادثة.
- إعداد 2FA وrecovery للحساب المخصص مسؤولية المالك وحده؛ لا تحفظ الأداة password أو recovery codes ولا تديرها.

## خصائص OAuth والـcallback والـtoken

طلب consent يثبت القيم التالية:

- `response_type=code`
- `scope=https://www.googleapis.com/auth/gmail.send`
- `access_type=offline`
- `prompt=consent`
- `code_challenge_method=S256`
- `include_granted_scopes=false`
- لا `login_hint` ولا email/account identifier.

الـcallback يقبل `GET /oauth/callback` فقط وHost مطابقًا حرفيًا لـ`127.0.0.1:<bound-port>`. نجاحه يقبل `state` و`code` مرة واحدة لكل منهما، ومعهما `scope` اختياري مرة واحدة فقط إذا ساوى `https://www.googleapis.com/auth/gmail.send` تمامًا، و`iss` اختياري مرة واحدة فقط إذا ساوى `https://accounts.google.com` بمقارنة نصية حرفية بعد فك form encoding. لا توجد prefix match أو URL normalization: تُرفض slash الزائدة وuserinfo وsubdomain وquery وhomograph والقيمة الداخلية المعاد ترميزها ومحارف التحكم والمسافات المحيطة، كما يُرفض أي اسم بمع حالة مختلفة أو أي مفتاح مكرر. مسار `access_denied` يسمح بـ`state+error` و`iss` الاختياري نفسه فقط ويرفض `scope`. رفض issuer أو أي callback مشوه لا يستهلك الجلسة، فيظل callback صحيح لاحق صالحًا، بينما replay بعد القبول يظل مرفوضًا. قيمة callback scope metadata للتوافق فقط وليست هوية موثوقة أو تفويضًا نهائيًا؛ token response يظل المرجع الملزم للنطاق الدقيق. المقارنة مع `state` constant-time عند تساوي الطول. response HTML ثابت لا يعرض code أو state أو email، ويستخدم `no-store` و`Referrer-Policy: no-referrer` وCSP `default-src 'none'; frame-ancestors 'none'` و`X-Frame-Options: DENY`.

ينص [RFC 9207](https://www.rfc-editor.org/rfc/rfc9207) على أن `iss` قد يظهر في authorization response بما فيه error response، وأن العميل يقارنه بالـissuer المتوقع بمقارنة نصية بسيطة ويرفض عدم التطابق. تستخدم هذه الأداة issuer ثابتًا واحدًا مرتبطًا بطلب Google الثابت، مع سياسة توافق محلية تسمح بغياب `iss` لكنها لا تتجاهله عند حضوره.

الانتظار محدود بخمس دقائق، وtoken fetch محدود بعشرين ثانية مع abort. response محدود بـ64 KiB ويجب أن يكون JSON صالحًا، ويُرفض redirect أو HTTP غير 200. النجاح يتطلب:

- `refresh_token` غير فارغ ومحدود.
- `access_token` غير فارغ ومحدود، للتحقق فقط ولا يُحفظ.
- `token_type` يساوي `Bearer`.
- returned scope يساوي `gmail.send` الكامل أعلاه فقط، بلا scopes إضافية وبلا افتراض عند غيابه.
- `expires_in` عدد صحيح موجب ومحدود.

هذه الضوابط تصف أداة التفويض، بينما نجاح token واستخدامه في محاولة self-test الحالية مبلّغان من المالك فقط. لا تثبت هوية الحساب مستقلًا، ولا تقيس تاريخ انتهاء token الفردي أو استمرار صلاحيته للإنتاج.

## حالة التطبيق والبريد الآن

- [`delivery.ts`](<../lib/email/delivery.ts>) ما زال يقرأ `RESEND_API_KEY` و`EMAIL_FROM` ويرسل إلى `https://api.resend.com/emails`.
- [`actions.ts`](<../lib/booking/actions.ts>) ما زال يستخدم `deliverEmail` لإشعارات الحجز والاستفسار.
- [`status-email.ts`](<../lib/admin/bookings/status-email.ts>) ما زال يحتوي gate خاصًا بـResend.
- البريد الحالي best-effort: فشله لا يلغي الحجز أو تغيير الحالة.
- Gmail OAuth local CLI ليس runtime email integration، ولم يغير أيًا من هذه العقود.
- بريد Supabase Auth منفصل؛ لا تعالج هذه الأداة invite/recovery الخاصة به.
- ملف أسرار Supabase الإنتاجي الصارم ذو المفاتيح الثلاثة بقي خارج النطاق وغير معدل.

## Testing مقابل Production — مانع إطلاق قائم

- أحدث لقطة Audience تعرض External OAuth في `Testing` مع test user واحد؛ هذا مناسب للإثبات المحلي المحدود الذي حدث، لا للإرسال العام من runtime.
- Google توثق أن refresh token لمشروع External في `Testing` ينتهي بعد 7 أيام عندما تشمل الصلاحيات نطاقًا مثل `gmail.send` وليس basic profile فقط. هذا حد عام معروف، لا قياسًا لتاريخ انتهاء token الفردي.
- لا يمكن استنتاج تاريخ انتهاء refresh token الفردي بدقة من token response، لذلك لا يُدعى expiry date أو صلاحية دائمة. هذا القيد يمنع اتخاذ token الاختبار أساسًا دائمًا لإشعارات الإنتاج.
- زر `Publish app` لم يُستخدم، ولا توجد سلطة حالية لنشره. رسالة Verification Center بأن verification غير مطلوب بسبب `Testing` لا تعني production verification أو personal-use exception مؤكدًا.
- الوثائق العامة تذكر استثناءات محتملة للاستخدام الشخصي أو عدد قليل من مستخدمي OAuth المعروفين، لكن مستلمي البريد ليسوا هم OAuth grant users؛ لا يُستنتج من ذلك تلقائيًا أن إطلاق runtime على `workers.dev` مؤهل للاستثناء.
- domain verification وowned-domain policy ومعايير Branding/production يظلون **NO-GO** غير محسومين؛ لا نفترض أن `workers.dev` يثبت الملكية، ولا نخترع homepage/privacy/terms/domain أو نطلب card أو billing لتجاوز الغموض.
- Gmail API نفسه يستطيع الإرسال من حساب Gmail بلا custom sending domain، لكن هذا لا يحل متطلبات OAuth production ولا يدمج provider في التطبيق.
- لا يُعاد استخدام Desktop test client كتبرير لتبني backend إنتاجي. تصميم runtime المستقبلي يحتاج تفويضًا منفصلًا وحسم نوع client وhostname وverification وتخزين الأسرار.
- لا billing ولا domain purchase ولا قبول تكلفة ضمن هذه الأداة أو هذا التحديث.

## التحقق المحلي المنفذ والمطلوب

تحتوي [`gmail-self-test.test.mjs`](<../tests/gmail-self-test.test.mjs>) على 17 اختبارًا مركزًا تستخدم بيانات fictional وmock `fetch` وmock filesystem وprompt محقونًا فقط. تغطي default وinvalid flags بلا I/O، وثوابت paths/endpoints/scope، ومخطط refresh document والـclient binding والعمر الأقصى، وsymlink/non-regular/oversize/malformed/wrong client type، والإلغاء بلا network، وعناوين Gmail وheader injection، وفك MIME وUTF-8 العربي، وrefresh POST ثم send POST واحدين، وscope response الغائب أو الإضافي، وredirect/denial/malformed/oversize، وledger الموجود وسباق `wx`، وفشل write/sync/close، وtimeout/نتيجة الإرسال المبهمة بلا retry، وحجب التشغيل التالي، وredaction الكامل.

كانت اختبارات أداة التفويض تضم 37 حالة mock ناجحة في مرحلة تنفيذها، بما فيها إصلاح `iss`؛ هذه نتيجة تاريخية ولم تُعَد في هذا التحديث التوثيقي. أعاد الوالد بشكل مستقل الأوامر المركزة التالية لأداة self-test:

```powershell
node --test tests/gmail-self-test.test.mjs
node scripts/send-gmail-self-test.mjs
npm run lint
npm run typecheck
```

نجحت الاختبارات 17/17، وأثبت الوضع الافتراضي `OFFLINE_PLAN_ONLY` صفر external file read/write أو network أو prompt أو email، ونجح lint وtypecheck. كل network في الاختبار المركز mock فقط؛ لا يدخل `--send-self-test` أو `--authorize` في حزمة التحقق الآلي، ولم يشغلهما العامل أو الوالد.

أحدث تشغيل شامل معروف لـ`npm test` **فشل** بعد نجاح 537/538: فشل `wait-bootstrap-row-lock` في fixture PostgreSQL الأصلي بعد `P0001` ثم `ENOENT` لملف barrier log مؤقت. أبلغ العامل المنفذ أن المجموعة الكاملة نجحت لديه 538/538، لكن الوالد لم يعِد إنتاج النجاح استقلاليًا. هذا الفشل خارج Gmail ولم يحدث تغيير كود لمعالجته؛ لا تُوصف المجموعة الكاملة بأنها ناجحة حاليًا، ولا تُستخدم إعادة تشغيل عمياء أو skip. النتائج العامة السابقة مثل 484/484 أو 459/459 تبقى تاريخية مؤرخة. **تحديث 2026-11-10:** بعد إصلاح الاختبار الأصلي وحده، نجح `npm test` الشامل لدى الوالد 538/538.

نجاح التفويض والإرسال الذاتي ووصول الرسالة كلها أبلغ بها المالك/المستخدم، لا قراءة مستقلة لملفات الاعتماد أو Gmail API/Inbox من العامل.

## الخطوات التالية بعد اكتمال الاختبار الذاتي المحلي

1. لا يُعاد `--send-self-test` ولا يُحذف attempt ledger، ولا يُعاد `--authorize` لمجرد تكرار الدليل. النتيجة الحالية هي **USER-REPORTED DELIVERY** لمحاولة واحدة فقط.
2. يراجع المالك Windows permissions للمجلد والملفات الخارجية يدويًا؛ mode `0600` لا يثبت Windows ACL ولا encryption at rest، ولم يراجع العامل الصلاحيات الفعلية.
3. يحسم المالك هل سيُعتمد Gmail API أصلًا كمزود إنتاجي أم يبقى Resend هو المسار؛ نجاح self-test لا يتخذ القرار نيابةً عنه.
4. قبل أي تبنٍ إنتاجي، يلزم حسم OAuth publishing/production verification أو exception المؤكد، ومتطلبات Branding/domain، ونوع client/runtime، وعمر/تجديد token، وتخزين الأسرار المشفر وصلاحيات الوصول.
5. تغيير provider أو runtime، ورفع secrets إلى Cloudflare، والنشر، وإرسال إشعار حجز خيالي، وقياس ظهوره وتسليمه خلال دقيقة كلها أعمال منفصلة تحتاج تفويضًا جديدًا ومراجعة نهائية.
6. لا Publish App ولا تعبئة domain أو homepage/privacy/terms بقيم غير معتمدة، ولا card/billing أو شراء، ولا فتح عام بناءً على هذه التجربة المحلية.

## المخاطر التشغيلية الباقية

- `invalid_grant` أو revoke أو تغيير password أو انتهاء Testing token أو سياسات Google قد تتطلب consent جديدًا من المالك؛ الأداة لا تبدأ consent تلقائيًا.
- لا retry أعمى بعد نتيجة إرسال مبهمة؛ timeout بعد وصول send request قد يكرر الرسالة، ولذلك يمنع ledger أي تشغيل لاحق.
- quota وmailbox sending limits والتسليم خلال دقيقة لم تُختبر. إفادة «تمام وصلت» لا توفر timestamp مستقلًا للوصول ولا قياسًا لزمن التسليم.
- Gmail sender يجب أن يطابق الحساب الموافق أو alias مسموحًا به. المالك أكد اختيار الحساب نفسه وشغّل self-test ذاتيًا، لكن التطابق لم يُتحقق منه عبر profile API.
- personal-use/few-known-users exception لا يُفترض انطباقه تلقائيًا؛ مستلمو رسائل الحجز ليسوا OAuth grant users.
- لا يجوز وصف Gmail runtime أو الإنتاج بأنه جاهز رغم اكتمال email proof اليدوي المحدود. Testing لسبعة أيام كقيد عام، وproduction verification/domain، واعتماد المزود، ودمج runtime، وتخزين الأسرار، والنشر، وقياس الدقيقة تظل **NO-GO** غير محسومة.

## المصادر الرسمية المرجعية

- [RFC 9207: OAuth 2.0 Authorization Server Issuer Identification](https://www.rfc-editor.org/rfc/rfc9207)
- [OAuth production policy compliance](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance?hl=en)
- [Sensitive scope verification and exceptions](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification?hl=en)
- [Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes?hl=en)
- [OAuth 2.0 for installed apps](https://developers.google.com/identity/protocols/oauth2/native-app?hl=en)
- [Refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)
- [Create and send Gmail messages](https://developers.google.com/workspace/gmail/api/guides/sending?hl=en)
- [users.messages.send](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send?hl=en)
- [Gmail API usage limits](https://developers.google.com/workspace/gmail/api/reference/quota?hl=en)

**الحالة النهائية:** أبلغ المالك أن التفويض المحلي الجديد نجح وأن refresh token حُفظ للنطاق الوحيد `gmail.send` وفق metadata المنقحة أعلاه. شغّل المالك وحده محاولة self-test الخيالية الواحدة، ثم أبلغ المستخدم «تمام وصلت»؛ تسجل النتيجة **USER-REPORTED DELIVERY** بلا Gmail API output IDs أو تحقق Inbox مستقل أو قياس دقيقة. لم يقرأ العامل أو الوالد الاعتمادات الحقيقية ولم ينفذا OAuth أو send حيًا. لم يتغير runtime أو Resend أو Supabase Auth، ولم تُرفع secrets أو يحدث deploy أو Publish App. القرار الإنتاجي يظل **NOT GO**.

## تحديث لاحق: مزود Gmail API اختياري في runtime (كود محلي فقط)

يحل هذا القسم محل عبارات «حالة التطبيق والبريد الآن» أعلاه بخصوص الكود فقط؛ لم يتغير قرار **NOT GO**.

- أضيف إلى [`delivery.ts`](<../lib/email/delivery.ts>) مزود Gmail API بجانب Resend، ويُختار صراحةً عبر text variable غير سري `EMAIL_PROVIDER` بقيمة `resend` أو `gmail` فقط. غيابه أو فراغه يُبقي السلوك القديم (Resend عند وجود `RESEND_API_KEY` و`EMAIL_FROM`)؛ أي قيمة أخرى تعني «غير مهيأ». لا يوجد fallback بين المزودين أثناء التشغيل.
- أسماء الإعداد: `GMAIL_CLIENT_ID` و`GMAIL_CLIENT_SECRET` و`GMAIL_REFRESH_TOKEN` أسرار للخادم فقط ولا تُسبق أبدًا بـ`NEXT_PUBLIC_`، و`GMAIL_SENDER_EMAIL` text variable للمرسل. نقص أي منها أو كونه مسافات فقط يعني «غير مهيأ» بلا network.
- الإرسال: refresh POST واحد إلى `https://oauth2.googleapis.com/token` ثم POST واحد إلى `https://gmail.googleapis.com/gmail/v1/users/me/messages/send` برسالة MIME `text/html; charset=UTF-8` بترميز base64، مع timeout عشر ثوانٍ وبلا redirects أو retries. access token يُخزن مؤقتًا في الذاكرة حتى 60 ثانية قبل انتهائه ويُمسح عند 401. السجلات تحمل رمز الفشل العام فقط.
- صار gate في [`status-email.ts`](<../lib/admin/bookings/status-email.ts>) محايدًا تجاه المزود عبر `isEmailConfigured`.
- الاختبارات في [`email-delivery.test.mjs`](<../tests/email-delivery.test.mjs>) تستخدم mock `fetch` وقيمًا خيالية فقط؛ لم يحدث اتصال بـGoogle ولم تُرسل رسالة.
- **غير مهيأ وغير مثبت حيًا:** لم تُضبط هذه المتغيرات في أي بيئة، ولم تُرفع secrets إلى Cloudflare، ولم يحدث deploy أو إرسال حقيقي عبر هذا المسار.
- الإنتاج يتطلب نقل OAuth app في Google إلى حالة `Production` (refresh tokens في `Testing` تنتهي بعد 7 أيام) ثم إصدار refresh token جديد بعد ذلك؛ token الاختبار المحلي الحالي لا يصلح أساسًا للإنتاج. يظل حسم verification/Branding/domain شرطًا قائمًا.
