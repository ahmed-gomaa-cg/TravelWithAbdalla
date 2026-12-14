# إصلاح حفظ query عند تبديل اللغة بلا JavaScript

## النتيجة

صار رابط تبديل اللغة في SSR يحافظ على query string كاملة، بما فيها القيم المتكررة والفارغة وUnicode ومعلمات الفلاتر وUTM، مع بقاء التنقل عبر عنصر `<a>` وتحميل مستند كامل.

- العربي يظل بلا بادئة بعد canonicalization، والإنجليزي على `/en`.
- الرابط العربي المقصود يُبنى أولًا ببادئة `/ar` الصريحة كي يمر عبر middleware ويحدّث cookie باسم `NEXT_LOCALE` قبل التحويل إلى المسار العربي canonical.
- `lang` و`dir` يتحدثان مع المستند الجديد، ولا يُستخدم soft navigation.
- المسار يأتي فقط من `usePathname`، واللغة الهدف محصورة في اللغتين المدعومتين؛ لا تُستخدم قيمة origin أو مسار مقدمة من query لبناء رابط خارجي.

## السبب والإصلاح

كان `useSearchParams` يحفظ query بعد تشغيل JavaScript، لكن fallback داخل `Suspense` يرسم الرابط من دون query أثناء SSR. مررت الصفحة العامة `searchParams` التي حلّتها خادميًا إلى `SiteHeader` ثم إلى fallback في `LanguageSwitcher`. بعد hydration يظل `useSearchParams` هو المصدر، لذلك تعكس النقرات الحالة الأحدث في المتصفح بدل snapshot الخادمي.

تجميع query في العميل يستخدم سجلًا بلا prototype، وتتم إضافة المفاتيح والقيم إلى `URLSearchParams` مباشرة؛ لذلك تبقى مفاتيح مثل `__proto__` و`constructor` بيانات خاملة ولا تلوّث prototype.

الخاصية اختيارية حتى تظل استدعاءات `SiteHeader` التي لا تملك `searchParams`، مثل صفحة 404، على سلوكها السابق.

## إعادة الإنتاج

1. عطّل JavaScript وافتح `/trips?type=packages&x=1&x=2`.
2. بدّل إلى الإنجليزية؛ رابط SSR هو `/en/trips?type=packages&x=1&x=2`.
3. من `/en/trips?type=packages&x=1&x=2` بدّل إلى العربية؛ رابط SSR يبدأ `/ar/trips?type=packages&x=1&x=2` ثم يحفظ middleware اختيار اللغة ويحوّله إلى `/trips?type=packages&x=1&x=2`.

## التحقق والحدود

نجح الأمر المستهدف:

```text
node --test tests/language-switcher.test.mjs tests/routing.test.mjs
```

النتيجة: 14 اختبارًا ناجحًا، منها رندر ReactDOM Server فعلي لاتجاهي اللغة، المسارات المتداخلة، القيم المتكررة والفارغة وUnicode، escaping وسلامة prototype، same-origin، وسلوك query الأحدث بعد hydration.

لم يُشغّل هذا العامل build أو تدقيق المتصفح أو البوابات الكاملة؛ يتولى العامل الأب تشغيلها بعد اكتمال العمل المتوازي. لم تُعدّل السياسات أو تقارير التدقيق القديمة، ولا يوجد نشر.
