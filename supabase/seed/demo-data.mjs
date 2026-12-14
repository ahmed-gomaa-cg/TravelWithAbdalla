// DEMO DATASET for review only (step 1). Single source of truth for supabase/seed.sql and for
// TRANSLATIONS_TO_REVIEW.md: both files are generated from this module by
// `npm run seed:generate` (a test fails if they drift).
//
// Honesty rules for this dataset:
//  - Everything is an example: trips, prices, seat counts, dates, itineraries and inclusions are
//    illustrative until the owner replaces them (every row has is_demo = true).
//  - No bookings, payments, reviews, customers, phone numbers, e-mails or account ids are invented.
//  - Photos are illustrative stock images (Unsplash) and say so in the alt text. The two
//    Cairo/Giza sightseeing trips have NO photo rows on purpose: there is no suitable image yet.
//  - IDs are deterministic constants so the seed can be re-applied safely (ON CONFLICT DO NOTHING).

// Static JSON works in Node's generator and in Next's server bundle without import.meta URL rewriting.
import registry from "../../lib/content/settings-registry.json" with { type: "json" };

/** Deterministic UUID: two hex digits identify the table, the number identifies the row. */
export function uid(prefix, n) {
  return `${prefix}000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

const DESERT_PHOTO = "https://images.unsplash.com/photo-1473580044384-7ba9967e16a0?auto=format&fit=crop&w=1200&q=85";
const BEACH_PHOTO = "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1200&q=84";
const YACHT_PHOTO = "https://images.unsplash.com/photo-1540946485063-a40da27545f8?auto=format&fit=crop&w=1200&q=84";
const PHOTO_CREDIT = "Unsplash (illustrative stock photo)";

// ---------------------------------------------------------------------------
// media_assets (real brand files copied to /public/brand; the icon is a transparent-margin crop)
// ---------------------------------------------------------------------------
export const media_assets = [
  {
    id: uid("b1", 1), kind: "logo", storage_bucket: null, storage_path: null, external_url: "/brand/icon-trimmed.png",
    alt_ar: "رمز الشراع الخاص بشعار سافر مع عبدالله", alt_en: "Sailboat icon from the Travel with Abdallah logo",
    is_decorative: false, is_illustrative: false, credit: null, width: 384, height: 354, is_public: true, is_demo: false,
  },
  {
    id: uid("b1", 2), kind: "logo", storage_bucket: null, storage_path: null, external_url: "/brand/wordmark.png",
    alt_ar: "شعار سافر مع عبدالله بالاسم", alt_en: "Travel with Abdallah wordmark",
    is_decorative: false, is_illustrative: false, credit: null, width: 2172, height: 724, is_public: true, is_demo: false,
  },
  {
    id: uid("b1", 3), kind: "logo", storage_bucket: null, storage_path: null, external_url: "/brand/logo-white.png",
    alt_ar: "شعار سافر مع عبدالله بالأبيض للخلفيات الداكنة", alt_en: "Travel with Abdallah logo in white for dark backgrounds",
    is_decorative: false, is_illustrative: false, credit: null, width: 1536, height: 1024, is_public: true, is_demo: false,
  },
];

// ---------------------------------------------------------------------------
// destinations (4)
// ---------------------------------------------------------------------------
export const destinations = [
  {
    id: uid("a1", 1), slug: "fayoum",
    name_ar: "الفيوم", name_en: "Fayoum",
    description_ar: "واحة قريبة من القاهرة، تضم بحيرة قارون ومحمية وادي الريان وقرى هادئة، وتناسب رحلات اليوم الواحد.",
    description_en: "An oasis close to Cairo with Lake Qarun, the Wadi El Rayan protected area and quiet villages. It suits day trips well.",
    best_time_ar: "من أكتوبر إلى أبريل حيث يكون الطقس معتدلًا.",
    best_time_en: "October to April, when the weather is mild.",
    cover_image_url: DESERT_PHOTO,
    cover_image_alt_ar: "كثبان رملية. صورة توضيحية وليست صورة للفيوم.",
    cover_image_alt_en: "Sand dunes. An illustrative photo, not a picture of Fayoum.",
    cover_image_is_illustrative: true, is_coastal: false,
    seo_title_ar: "رحلات الفيوم | داي يوز ووادي الريان", seo_title_en: "Fayoum Trips | Day Use and Wadi El Rayan",
    seo_description_ar: "رحلات يوم واحد إلى الفيوم ووادي الريان مع مواصلات من القاهرة والجيزة.",
    seo_description_en: "One-day trips to Fayoum and Wadi El Rayan with transport from Cairo and Giza.",
    sort_order: 10, is_active: true, is_demo: true,
  },
  {
    id: uid("a1", 2), slug: "ain-sokhna",
    name_ar: "العين السخنة", name_en: "Ain Sokhna",
    description_ar: "مصيف على خليج السويس قريب من القاهرة، مناسب لرحلات اليخوت وعطلات نهاية الأسبوع.",
    description_en: "A Gulf of Suez coast resort area close to Cairo, well suited to yacht days and weekend breaks.",
    best_time_ar: "الربيع والخريف للتنزه، والصيف للسباحة.",
    best_time_en: "Spring and autumn for outings, summer for swimming.",
    cover_image_url: BEACH_PHOTO,
    cover_image_alt_ar: "شاطئ. صورة توضيحية وليست صورة للعين السخنة.",
    cover_image_alt_en: "A beach. An illustrative photo, not a picture of Ain Sokhna.",
    cover_image_is_illustrative: true, is_coastal: true,
    seo_title_ar: "رحلات العين السخنة | يخوت وباقات إقامة", seo_title_en: "Ain Sokhna Trips | Yachts and Stay Packages",
    seo_description_ar: "رحلات يخوت وباقات إقامة في العين السخنة بمواعيد قريبة.",
    seo_description_en: "Yacht trips and stay packages in Ain Sokhna with upcoming dates.",
    sort_order: 20, is_active: true, is_demo: true,
  },
  {
    id: uid("a1", 3), slug: "hurghada",
    name_ar: "الغردقة", name_en: "Hurghada",
    description_ar: "مدينة على البحر الأحمر معروفة بالشواطئ والغوص والسنوركل، وتناسب الباقات الأطول.",
    description_en: "A Red Sea city known for its beaches, diving and snorkelling. It suits longer stay packages.",
    best_time_ar: "على مدار العام، وأفضل الأوقات من مارس إلى مايو ومن سبتمبر إلى نوفمبر.",
    best_time_en: "All year round, and especially from March to May and September to November.",
    cover_image_url: BEACH_PHOTO,
    cover_image_alt_ar: "شاطئ استوائي. صورة توضيحية وليست صورة للغردقة.",
    cover_image_alt_en: "A tropical beach. An illustrative photo, not a picture of Hurghada.",
    cover_image_is_illustrative: true, is_coastal: true,
    seo_title_ar: "رحلات الغردقة | باقات إقامة ورحلات بحرية", seo_title_en: "Hurghada Trips | Stay Packages and Boat Days",
    seo_description_ar: "باقات إقامة ورحلات بحرية في الغردقة بمواعيد قريبة.",
    seo_description_en: "Stay packages and boat days in Hurghada with upcoming dates.",
    sort_order: 30, is_active: true, is_demo: true,
  },
  {
    id: uid("a1", 4), slug: "cairo-giza",
    name_ar: "القاهرة والجيزة", name_en: "Cairo and Giza",
    description_ar: "قلب مصر التاريخي، حيث الأهرامات وأبو الهول وسقارة، وتصلح لرحلات المعالم في يوم واحد.",
    description_en: "The historic heart of Egypt, home to the Pyramids, the Sphinx and Saqqara. It is ideal for one-day sightseeing tours.",
    best_time_ar: "من أكتوبر إلى أبريل لطقس أخف.",
    best_time_en: "October to April for cooler weather.",
    cover_image_url: null, cover_image_alt_ar: null, cover_image_alt_en: null,
    cover_image_is_illustrative: false, is_coastal: false,
    seo_title_ar: "رحلات القاهرة والجيزة | الأهرامات وسقارة", seo_title_en: "Cairo and Giza Trips | Pyramids and Saqqara",
    seo_description_ar: "رحلات معالم ليوم واحد في القاهرة والجيزة.",
    seo_description_en: "One-day sightseeing trips in Cairo and Giza.",
    sort_order: 40, is_active: true, is_demo: true,
  },
];

// ---------------------------------------------------------------------------
// trip_types (4)
// ---------------------------------------------------------------------------
export const trip_types = [
  {
    id: uid("a2", 1), slug: "day-use", name_ar: "داي يوز", name_en: "Day use", icon: "sun",
    intro_ar: "يوم كامل في مكان مميز مع مواصلات ومشرف، وتعود في نفس اليوم.",
    intro_en: "A full day at a great spot with transport and a supervisor, and you are back the same day.",
    seo_title_ar: "رحلات داي يوز", seo_title_en: "Day-Use Trips",
    seo_description_ar: "رحلات داي يوز ليوم واحد مع مواصلات من القاهرة والجيزة.", seo_description_en: "One-day day-use trips with transport from Cairo and Giza.",
    sort_order: 10, is_active: true, is_demo: true,
  },
  {
    id: uid("a2", 2), slug: "yachts", name_ar: "يخوت ولانشات", name_en: "Yachts and boats", icon: "sailboat",
    intro_ar: "رحلات بحرية بيخت أو لانش مع وقت للسباحة والاسترخاء.",
    intro_en: "Sea trips by yacht or boat with time to swim and relax.",
    seo_title_ar: "رحلات يخوت ولانشات", seo_title_en: "Yacht and Boat Trips",
    seo_description_ar: "رحلات يخوت ولانشات في العين السخنة والغردقة.", seo_description_en: "Yacht and boat trips in Ain Sokhna and Hurghada.",
    sort_order: 20, is_active: true, is_demo: true,
  },
  {
    id: uid("a2", 3), slug: "packages", name_ar: "باقات إقامة", name_en: "Stay packages", icon: "bed",
    intro_ar: "إقامة لليلة أو أكثر مع المواصلات والأنشطة المذكورة في كل باقة.",
    intro_en: "A stay of one night or more, with the transport and activities listed in each package.",
    seo_title_ar: "باقات إقامة", seo_title_en: "Stay Packages",
    seo_description_ar: "باقات إقامة في الغردقة والعين السخنة.", seo_description_en: "Stay packages in Hurghada and Ain Sokhna.",
    sort_order: 30, is_active: true, is_demo: true,
  },
  {
    id: uid("a2", 4), slug: "sightseeing", name_ar: "معالم مصر", name_en: "Egypt sightseeing", icon: "landmark",
    intro_ar: "جولات ليوم واحد لأشهر المعالم مع مرشد ومواصلات.",
    intro_en: "One-day tours of well-known landmarks with a guide and transport.",
    seo_title_ar: "رحلات معالم مصر", seo_title_en: "Egypt Sightseeing Tours",
    seo_description_ar: "جولات معالم ليوم واحد في القاهرة والجيزة.", seo_description_en: "One-day landmark tours in Cairo and Giza.",
    sort_order: 40, is_active: true, is_demo: true,
  },
];

// ---------------------------------------------------------------------------
// pickup_points (3). Names are sample names, not verified addresses.
// ---------------------------------------------------------------------------
export const pickup_points = [
  {
    id: uid("a3", 1), name_ar: "القاهرة - نقطة تحرك تجريبية", name_en: "Cairo - sample pickup point",
    city_ar: "القاهرة", city_en: "Cairo",
    address_note_ar: "العنوان الفعلي يحدده صاحب الشركة.", address_note_en: "The real address is set by the owner.",
    map_url: null, sort_order: 10, is_active: true, is_demo: true,
  },
  {
    id: uid("a3", 2), name_ar: "الجيزة - ميدان الرماية", name_en: "Giza - Remaya Square",
    city_ar: "الجيزة", city_en: "Giza",
    address_note_ar: "مثال من وثيقة المواصفات. يؤكده صاحب الشركة.", address_note_en: "An example from the specification, to be confirmed by the owner.",
    map_url: null, sort_order: 20, is_active: true, is_demo: true,
  },
  {
    id: uid("a3", 3), name_ar: "الفيوم - نقطة تحرك تجريبية", name_en: "Fayoum - sample pickup point",
    city_ar: "الفيوم", city_en: "Fayoum",
    address_note_ar: "العنوان الفعلي يحدده صاحب الشركة.", address_note_en: "The real address is set by the owner.",
    map_url: null, sort_order: 30, is_active: true, is_demo: true,
  },
];

const P_CAIRO = uid("a3", 1);
const P_GIZA = uid("a3", 2);
const P_FAYOUM = uid("a3", 3);
const SAMPLE_CANCELLATION_AR = "نص تجريبي: سياسة الإلغاء النهائية تؤكدها الشركة قبل الإطلاق.";
const SAMPLE_CANCELLATION_EN = "Sample text: the final cancellation policy will be confirmed by the company before launch.";

// ---------------------------------------------------------------------------
// trips (8). Each entry carries its children; they are flattened into rows below.
// departures: [date, end_date|null, capacity, price_adult_override|null]
// itinerary:  [day, "HH:MM"|null, title_ar, title_en, description_ar, description_en]
// pickups:    [pickup_point_id, "HH:MM", extra_price]
// extras:     [name_ar, name_en, price, per_person]
// images:     [url, alt_ar, alt_en]
// ---------------------------------------------------------------------------
const tripSpecs = [
  {
    n: 1, slug: "fayoum-wadi-el-rayan-day-use", type: 1, destination: 1, featured: true,
    title_ar: "داي يوز وادي الريان في الفيوم", title_en: "Wadi El Rayan Day Use, Fayoum",
    summary_ar: "يوم كامل عند شلالات وادي الريان وبحيراته وكثبانه، مع مواصلات من القاهرة والجيزة.",
    summary_en: "A full day at the Wadi El Rayan waterfalls, lakes and dunes, with transport from Cairo and Giza.",
    description_ar: "نتحرك صباحًا من القاهرة والجيزة إلى الفيوم، ثم نقضي اليوم في محمية وادي الريان بين الشلالات والبحيرات والكثبان. تتخلل اليوم فترات حرة للراحة والتصوير ووجبة غداء، ثم نعود في المساء.",
    description_en: "We leave Cairo and Giza in the morning and drive to Fayoum, then spend the day in the Wadi El Rayan protected area between the waterfalls, the lakes and the dunes. There is free time for photos and rest, plus lunch, and we head back in the evening.",
    duration_days: 1, duration_label_ar: "يوم واحد (حوالي 12 ساعة)", duration_label_en: "One day (about 12 hours)",
    price_adult: 850, price_child: 550, child_free_under_age: 4, deposit_percent: null,
    includes_ar: ["مواصلات مكيفة ذهابًا وإيابًا", "رسوم دخول المحمية", "مشرف رحلة طوال اليوم", "مياه شرب"],
    includes_en: ["Air-conditioned round-trip transport", "Protected area entrance fee", "A trip supervisor all day", "Drinking water"],
    excludes_ar: ["وجبة الغداء (يمكن إضافتها)", "المصروفات الشخصية", "الأنشطة الاختيارية"],
    excludes_en: ["Lunch (available as an add-on)", "Personal expenses", "Optional activities"],
    bring_ar: ["ملابس خفيفة وقبعة", "نظارة شمس وواقي شمس", "حذاء مريح للمشي", "ملابس إضافية للبلل"],
    bring_en: ["Light clothes and a hat", "Sunglasses and sunscreen", "Comfortable walking shoes", "Spare clothes in case you get wet"],
    seo_title_ar: "داي يوز وادي الريان الفيوم", seo_title_en: "Wadi El Rayan Day Use from Cairo",
    seo_description_ar: "رحلة يوم واحد إلى وادي الريان في الفيوم مع مواصلات من القاهرة والجيزة.",
    seo_description_en: "A one-day trip to Wadi El Rayan in Fayoum with transport from Cairo and Giza.",
    images: [[DESERT_PHOTO, "كثبان رملية. صورة توضيحية وليست صورة لوادي الريان.", "Sand dunes. An illustrative photo, not a picture of Wadi El Rayan."]],
    itinerary: [
      [1, "06:30", "التجمع والتحرك", "Meet and depart", "نلتقي في نقطة التحرك التي اخترتها ونتحرك إلى الفيوم.", "We meet at the pickup point you chose and set off for Fayoum."],
      [1, "09:30", "شلالات وادي الريان", "The Wadi El Rayan waterfalls", "نزور الشلالات والبحيرات مع وقت للتصوير.", "We visit the waterfalls and the lakes, with time for photos."],
      [1, "13:00", "الغداء والراحة", "Lunch and rest", "وقت للغداء والراحة في المحمية.", "Lunch and a rest in the protected area."],
      [1, "15:30", "الكثبان الرملية", "The sand dunes", "وقت حر بين الكثبان قبل العودة إلى القاهرة.", "Free time among the dunes before we return to Cairo."],
    ],
    pickups: [[P_CAIRO, "06:30", 0], [P_GIZA, "06:45", 0], [P_FAYOUM, "08:30", 0]],
    extras: [["وجبة غداء", "Lunch meal", 120, true]],
    departures: [["2026-11-06", null, 20, null], ["2026-11-20", null, 20, null], ["2026-12-04", null, 20, null], ["2026-12-18", null, 20, null]],
  },
  {
    n: 2, slug: "fayoum-tunis-village-qarun-day-use", type: 1, destination: 1, featured: false,
    title_ar: "داي يوز قرية تونس وبحيرة قارون", title_en: "Tunis Village and Lake Qarun Day Use",
    summary_ar: "يوم هادئ في قرية تونس على بحيرة قارون مع وقت للراحة والتجول.",
    summary_en: "A relaxed day in Tunis Village by Lake Qarun, with time to rest and wander.",
    description_ar: "رحلة بإيقاع هادئ إلى قرية تونس وبحيرة قارون، مناسبة للعائلات ومحبي التصوير. نقضي الوقت بين البحيرة والقرية مع غداء وفترة راحة.",
    description_en: "A slow-paced trip to Tunis Village and Lake Qarun, good for families and photography lovers. We spend the day between the lake and the village, with lunch and a rest.",
    duration_days: 1, duration_label_ar: "يوم واحد (حوالي 11 ساعة)", duration_label_en: "One day (about 11 hours)",
    price_adult: 800, price_child: 500, child_free_under_age: 4, deposit_percent: null,
    includes_ar: ["مواصلات مكيفة ذهابًا وإيابًا", "مشرف رحلة", "مياه شرب"],
    includes_en: ["Air-conditioned round-trip transport", "A trip supervisor", "Drinking water"],
    excludes_ar: ["وجبة الغداء", "المشتريات الشخصية"],
    excludes_en: ["Lunch", "Personal purchases"],
    bring_ar: ["ملابس مريحة", "كاميرا أو هاتف للتصوير", "نقود لشراء الهدايا"],
    bring_en: ["Comfortable clothes", "A camera or phone for photos", "Some cash for souvenirs"],
    seo_title_ar: "داي يوز قرية تونس وبحيرة قارون", seo_title_en: "Tunis Village and Lake Qarun Day Trip",
    seo_description_ar: "رحلة يوم واحد إلى قرية تونس وبحيرة قارون في الفيوم.",
    seo_description_en: "A one-day trip to Tunis Village and Lake Qarun in Fayoum.",
    images: [[DESERT_PHOTO, "كثبان رملية. صورة توضيحية وليست صورة لقرية تونس.", "Sand dunes. An illustrative photo, not a picture of Tunis Village."]],
    itinerary: [
      [1, "07:00", "التجمع والتحرك", "Meet and depart", "نتحرك من نقطة التحرك التي اخترتها إلى الفيوم.", "We leave from the pickup point you chose and head to Fayoum."],
      [1, "10:00", "بحيرة قارون", "Lake Qarun", "نقضي وقتًا على ضفاف البحيرة.", "We spend time on the shore of the lake."],
      [1, "13:00", "الغداء في القرية", "Lunch in the village", "غداء ووقت للتجول في قرية تونس.", "Lunch and time to wander around Tunis Village."],
      [1, "16:00", "العودة", "Return", "نعود إلى نقاط التحرك.", "We return to the pickup points."],
    ],
    pickups: [[P_CAIRO, "07:00", 0], [P_GIZA, "07:15", 0], [P_FAYOUM, "09:00", 0]],
    extras: [["وجبة غداء", "Lunch meal", 130, true]],
    departures: [["2026-11-07", null, 20, null], ["2026-11-21", null, 20, null], ["2026-12-05", null, 20, null]],
  },
  {
    n: 3, slug: "ain-sokhna-yacht-day", type: 2, destination: 2, featured: true,
    title_ar: "يوم على يخت في العين السخنة", title_en: "A Yacht Day in Ain Sokhna",
    summary_ar: "رحلة بحرية ليوم واحد على يخت مع وقت للسباحة والاسترخاء.",
    summary_en: "A one-day sea trip on a yacht with time to swim and relax.",
    description_ar: "نتحرك صباحًا من القاهرة والجيزة إلى العين السخنة، ثم نبحر على يخت لعدة ساعات مع فترات للسباحة والاسترخاء، ونعود في المساء. عدد الأماكن محدود.",
    description_en: "We leave Cairo and Giza in the morning for Ain Sokhna, then sail on a yacht for several hours with stops for swimming and relaxing, and return in the evening. Places are limited.",
    duration_days: 1, duration_label_ar: "يوم واحد (حوالي 12 ساعة)", duration_label_en: "One day (about 12 hours)",
    price_adult: 1400, price_child: 900, child_free_under_age: 3, deposit_percent: null,
    includes_ar: ["مواصلات مكيفة من القاهرة والجيزة", "رحلة اليخت", "سترات نجاة", "مياه ومشروبات باردة"],
    includes_en: ["Air-conditioned transport from Cairo and Giza", "The yacht trip", "Life jackets", "Water and soft drinks"],
    excludes_ar: ["وجبة الغداء (يمكن إضافتها)", "المصروفات الشخصية"],
    excludes_en: ["Lunch (available as an add-on)", "Personal expenses"],
    bring_ar: ["ملابس سباحة ومنشفة", "واقي شمس ونظارة", "حذاء مناسب للمركب"],
    bring_en: ["Swimwear and a towel", "Sunscreen and sunglasses", "Deck-friendly shoes"],
    seo_title_ar: "رحلة يخت العين السخنة", seo_title_en: "Ain Sokhna Yacht Trip",
    seo_description_ar: "رحلة يخت ليوم واحد في العين السخنة مع مواصلات من القاهرة والجيزة.",
    seo_description_en: "A one-day yacht trip in Ain Sokhna with transport from Cairo and Giza.",
    images: [[YACHT_PHOTO, "يخت أبيض في مياه مفتوحة. صورة توضيحية وليست صورة اليخت المستخدم.", "A white yacht on open water. An illustrative photo, not the yacht used on this trip."]],
    itinerary: [
      [1, "07:00", "التجمع والتحرك", "Meet and depart", "نتحرك من القاهرة والجيزة إلى العين السخنة.", "We leave Cairo and Giza for Ain Sokhna."],
      [1, "10:00", "الإبحار", "Setting sail", "نصعد إلى اليخت ونبدأ الرحلة البحرية.", "We board the yacht and begin the sea trip."],
      [1, "12:30", "السباحة والاسترخاء", "Swimming and relaxing", "وقت للسباحة وللغداء على متن اليخت.", "Time to swim, and lunch on board."],
      [1, "16:00", "العودة", "Return", "نعود إلى الميناء ثم إلى القاهرة والجيزة.", "We return to the port and then to Cairo and Giza."],
    ],
    pickups: [[P_CAIRO, "07:00", 0], [P_GIZA, "06:45", 0]],
    extras: [["غداء مأكولات بحرية", "Seafood lunch", 250, true]],
    departures: [["2026-11-13", null, 14, null], ["2026-11-27", null, 14, null], ["2026-12-11", null, 14, null], ["2026-12-25", null, 14, 1600]],
  },
  {
    n: 4, slug: "ain-sokhna-weekend-stay-package", type: 3, destination: 2, featured: false,
    title_ar: "باقة إقامة نهاية أسبوع في العين السخنة", title_en: "Ain Sokhna Weekend Stay Package",
    summary_ar: "ليلة واحدة في العين السخنة مع المواصلات ويوم على الشاطئ.",
    summary_en: "One night in Ain Sokhna with transport and a beach day.",
    description_ar: "باقة قصيرة لنهاية الأسبوع: نتحرك من القاهرة والجيزة، ونقيم ليلة في العين السخنة، ونقضي يومًا على الشاطئ ثم نعود. تفاصيل الإقامة تؤكدها الشركة لكل موعد.",
    description_en: "A short weekend package: we travel from Cairo and Giza, stay one night in Ain Sokhna, spend a day at the beach and return. The company confirms the accommodation details for each date.",
    duration_days: 2, duration_label_ar: "يومان وليلة", duration_label_en: "Two days, one night",
    price_adult: 2600, price_child: 1600, child_free_under_age: 5, deposit_percent: null,
    includes_ar: ["مواصلات مكيفة ذهابًا وإيابًا", "إقامة ليلة واحدة", "وجبة إفطار", "مشرف رحلة"],
    includes_en: ["Air-conditioned round-trip transport", "One night's accommodation", "Breakfast", "A trip supervisor"],
    excludes_ar: ["الغداء والعشاء", "الأنشطة الاختيارية", "المصروفات الشخصية"],
    excludes_en: ["Lunch and dinner", "Optional activities", "Personal expenses"],
    bring_ar: ["ملابس سباحة", "ملابس للمساء", "أدوات العناية الشخصية"],
    bring_en: ["Swimwear", "Clothes for the evening", "Personal care items"],
    seo_title_ar: "باقة إقامة العين السخنة", seo_title_en: "Ain Sokhna Weekend Package",
    seo_description_ar: "باقة إقامة ليلة في العين السخنة مع المواصلات.",
    seo_description_en: "A one-night stay package in Ain Sokhna with transport.",
    images: [[BEACH_PHOTO, "شاطئ استوائي. صورة توضيحية وليست صورة مكان الإقامة.", "A tropical beach. An illustrative photo, not a picture of the accommodation."]],
    itinerary: [
      [1, "08:00", "التحرك إلى العين السخنة", "Travel to Ain Sokhna", "نتحرك من القاهرة والجيزة ونصل إلى مكان الإقامة.", "We leave Cairo and Giza and arrive at the accommodation."],
      [1, "14:00", "الشاطئ والاسترخاء", "Beach and relaxing", "وقت حر على الشاطئ وفي مكان الإقامة.", "Free time at the beach and the accommodation."],
      [2, "10:00", "الإفطار والاستعداد للعودة", "Breakfast and check-out", "نتناول الإفطار ثم نستعد للعودة.", "We have breakfast and get ready to head back."],
      [2, "13:00", "العودة", "Return", "نعود إلى القاهرة والجيزة.", "We return to Cairo and Giza."],
    ],
    pickups: [[P_CAIRO, "08:00", 0], [P_GIZA, "07:45", 0]],
    extras: [],
    departures: [["2026-11-20", "2026-11-21", 30, null], ["2026-12-11", "2026-12-12", 30, null]],
  },
  {
    n: 5, slug: "hurghada-3-nights-stay-package", type: 3, destination: 3, featured: true,
    title_ar: "باقة إقامة الغردقة 3 ليالٍ", title_en: "Hurghada 3-Night Stay Package",
    summary_ar: "أربعة أيام وثلاث ليالٍ في الغردقة مع المواصلات وأوقات حرة على الشاطئ.",
    summary_en: "Four days and three nights in Hurghada with transport and free time at the beach.",
    description_ar: "باقة أطول للاستمتاع بالبحر الأحمر: مواصلات من القاهرة والجيزة، وإقامة ثلاث ليالٍ، وأيام مفتوحة على الشاطئ مع إمكانية إضافة رحلة بحرية. تفاصيل الإقامة تؤكدها الشركة لكل موعد.",
    description_en: "A longer package for enjoying the Red Sea: transport from Cairo and Giza, three nights of accommodation and open days at the beach, with the option to add a boat day. The company confirms the accommodation details for each date.",
    duration_days: 4, duration_label_ar: "4 أيام و3 ليالٍ", duration_label_en: "4 days, 3 nights",
    price_adult: 6800, price_child: 4200, child_free_under_age: 6, deposit_percent: 30,
    includes_ar: ["مواصلات مكيفة ذهابًا وإيابًا", "إقامة 3 ليالٍ", "وجبة إفطار يوميًا", "مشرف رحلة"],
    includes_en: ["Air-conditioned round-trip transport", "3 nights' accommodation", "Daily breakfast", "A trip supervisor"],
    excludes_ar: ["الغداء والعشاء", "الرحلات البحرية الاختيارية", "المصروفات الشخصية"],
    excludes_en: ["Lunch and dinner", "Optional boat trips", "Personal expenses"],
    bring_ar: ["ملابس سباحة ومنشفة", "واقي شمس", "أدوية شخصية إن وجدت", "بطاقة الهوية"],
    bring_en: ["Swimwear and a towel", "Sunscreen", "Any personal medication", "Your ID card"],
    seo_title_ar: "باقة إقامة الغردقة 3 ليالٍ", seo_title_en: "Hurghada 3-Night Package",
    seo_description_ar: "باقة إقامة 4 أيام و3 ليالٍ في الغردقة مع المواصلات.",
    seo_description_en: "A 4-day, 3-night stay package in Hurghada with transport.",
    images: [[BEACH_PHOTO, "شاطئ استوائي. صورة توضيحية وليست صورة الفندق أو الغردقة.", "A tropical beach. An illustrative photo, not a picture of the hotel or of Hurghada."]],
    itinerary: [
      [1, "05:30", "التحرك إلى الغردقة", "Travel to Hurghada", "نتحرك صباحًا من القاهرة والجيزة للوصول في يوم التحرك.", "We leave Cairo and Giza in the morning to arrive on the same day."],
      [1, "14:00", "الوصول والاستقرار", "Arrival and check-in", "نصل إلى مكان الإقامة ونستقر في الغرف لثلاث ليالٍ.", "We arrive at the accommodation and check in for three nights."],
      [2, null, "وقت حر على الشاطئ", "Free time at the beach", "نقضي اليوم على الشاطئ وفي مكان الإقامة.", "We spend the day at the beach and the accommodation."],
      [3, null, "يوم حر على الشاطئ", "Free day at the beach", "يوم مفتوح للشاطئ أو لرحلة اختيارية.", "An open day for the beach or an optional trip."],
      [4, "12:00", "تسجيل الخروج والعودة", "Check-out and return", "نغادر مكان الإقامة ونعود إلى القاهرة والجيزة.", "We check out and head back to Cairo and Giza."],
    ],
    pickups: [[P_CAIRO, "05:30", 0], [P_GIZA, "05:15", 0]],
    extras: [["رحلة بحرية اختيارية", "Optional boat trip", 900, true]],
    departures: [["2026-11-12", "2026-11-15", 24, null], ["2026-12-03", "2026-12-06", 24, null], ["2026-12-24", "2026-12-27", 24, 7400]],
  },
  {
    n: 6, slug: "hurghada-boat-snorkeling-day", type: 2, destination: 3, featured: false,
    title_ar: "يوم بحري وسنوركل في الغردقة", title_en: "Hurghada Boat and Snorkelling Day",
    summary_ar: "يوم على لانش مع السنوركل والسباحة وغداء على المركب.",
    summary_en: "A day on a boat with snorkelling, swimming and lunch on board.",
    description_ar: "رحلة بحرية ليوم واحد للمقيمين في الغردقة: نبحر على لانش إلى موقعين للسنوركل مع وقت للسباحة وغداء على المركب. المعدات وعدد المواقع تؤكدها الشركة.",
    description_en: "A one-day boat trip for guests staying in Hurghada: we sail to two snorkelling spots with time to swim and have lunch on board. The company confirms the equipment and the exact spots.",
    duration_days: 1, duration_label_ar: "يوم واحد (حوالي 7 ساعات)", duration_label_en: "One day (about 7 hours)",
    price_adult: 1100, price_child: 700, child_free_under_age: 5, deposit_percent: null,
    includes_ar: ["رحلة اللانش", "معدات السنوركل", "غداء على المركب", "مياه ومشروبات"],
    includes_en: ["The boat trip", "Snorkelling equipment", "Lunch on board", "Water and drinks"],
    excludes_ar: ["المواصلات من الفندق إلى المرسى", "المصروفات الشخصية"],
    excludes_en: ["Transport from your hotel to the marina", "Personal expenses"],
    bring_ar: ["ملابس سباحة ومنشفة", "واقي شمس", "ملابس للتغيير"],
    bring_en: ["Swimwear and a towel", "Sunscreen", "A change of clothes"],
    seo_title_ar: "رحلة بحرية وسنوركل الغردقة", seo_title_en: "Hurghada Boat and Snorkelling Trip",
    seo_description_ar: "رحلة لانش وسنوركل ليوم واحد في الغردقة.",
    seo_description_en: "A one-day boat and snorkelling trip in Hurghada.",
    images: [[BEACH_PHOTO, "شاطئ استوائي. صورة توضيحية وليست صورة مواقع الرحلة.", "A tropical beach. An illustrative photo, not a picture of the trip's snorkelling spots."]],
    itinerary: [
      [1, "08:30", "الصعود إلى اللانش", "Boarding the boat", "نلتقي في المرسى ونبدأ الرحلة.", "We meet at the marina and set off."],
      [1, "10:00", "السنوركل", "Snorkelling", "وقت للسنوركل في الموقع الأول.", "Time to snorkel at the first spot."],
      [1, "13:00", "الغداء على المركب", "Lunch on board", "غداء ووقت للسباحة والاسترخاء.", "Lunch, then time to swim and relax."],
      [1, "15:30", "العودة إلى المرسى", "Back to the marina", "نعود إلى المرسى.", "We return to the marina."],
    ],
    // Local trip: guests meet at the marina, so it has no Cairo/Giza/Fayoum pickup points.
    pickups: [],
    extras: [],
    departures: [["2026-11-14", null, 16, null], ["2026-11-28", null, 16, null], ["2026-12-12", null, 16, null]],
  },
  {
    n: 7, slug: "giza-pyramids-sphinx-day-tour", type: 4, destination: 4, featured: true,
    title_ar: "جولة الأهرامات وأبو الهول", title_en: "Giza Pyramids and Sphinx Day Tour",
    summary_ar: "جولة ليوم واحد في هضبة الأهرامات وأبو الهول مع مرشد.",
    summary_en: "A one-day tour of the Pyramids plateau and the Sphinx with a guide.",
    description_ar: "جولة مريحة في هضبة الأهرامات مع مرشد يشرح تاريخ المكان، ووقت للتصوير ثم زيارة أبو الهول. تؤكد الشركة تفاصيل تذاكر الدخول لكل موعد.",
    description_en: "A relaxed tour of the Giza plateau with a guide who explains the history of the site, time for photos and a visit to the Sphinx. The company confirms the entrance ticket details for each date.",
    duration_days: 1, duration_label_ar: "يوم واحد (حوالي 6 ساعات)", duration_label_en: "One day (about 6 hours)",
    price_adult: 950, price_child: 650, child_free_under_age: 4, deposit_percent: null,
    includes_ar: ["مواصلات مكيفة", "مرشد سياحي", "مياه شرب"],
    includes_en: ["Air-conditioned transport", "A tour guide", "Drinking water"],
    excludes_ar: ["تذاكر الدخول (تؤكدها الشركة)", "ركوب الجمال", "المصروفات الشخصية"],
    excludes_en: ["Entrance tickets (confirmed by the company)", "Camel rides", "Personal expenses"],
    bring_ar: ["حذاء مريح", "قبعة وواقي شمس", "مياه إضافية"],
    bring_en: ["Comfortable shoes", "A hat and sunscreen", "Extra water"],
    seo_title_ar: "جولة الأهرامات وأبو الهول", seo_title_en: "Pyramids and Sphinx Day Tour",
    seo_description_ar: "جولة ليوم واحد في الأهرامات وأبو الهول مع مرشد.",
    seo_description_en: "A one-day tour of the Pyramids and the Sphinx with a guide.",
    images: [],
    itinerary: [
      [1, "08:30", "التجمع والتحرك", "Meet and depart", "نلتقي في نقطة التحرك ونتجه إلى هضبة الأهرامات.", "We meet at the pickup point and head to the Giza plateau."],
      [1, "09:30", "هضبة الأهرامات", "The Giza plateau", "جولة مع المرشد ووقت للتصوير.", "A guided walk with time for photos."],
      [1, "12:00", "أبو الهول", "The Sphinx", "زيارة أبو الهول ووقت حر.", "A visit to the Sphinx, then some free time."],
      [1, "14:00", "العودة", "Return", "نعود إلى نقاط التحرك.", "We return to the pickup points."],
    ],
    pickups: [[P_CAIRO, "08:30", 0], [P_GIZA, "09:00", 0]],
    extras: [["ركوب الجمال", "Camel ride", 150, true]],
    departures: [["2026-11-06", null, 25, null], ["2026-11-20", null, 25, null], ["2026-12-04", null, 25, null], ["2026-12-18", null, 25, null]],
  },
  {
    n: 8, slug: "saqqara-memphis-day-tour", type: 4, destination: 4, featured: false,
    title_ar: "جولة سقارة وممفيس", title_en: "Saqqara and Memphis Day Tour",
    summary_ar: "جولة ليوم واحد لزيارة سقارة وممفيس مع مرشد.",
    summary_en: "A one-day tour of Saqqara and Memphis with a guide.",
    description_ar: "جولة هادئة بعيدًا عن الزحام لزيارة منطقة سقارة وهرم زوسر المدرج ثم متحف ممفيس المفتوح، مع مرشد وغداء اختياري. تؤكد الشركة تفاصيل تذاكر الدخول لكل موعد.",
    description_en: "A calm tour away from the crowds to visit the Saqqara area and the Step Pyramid of Djoser, then the Memphis open-air museum, with a guide and an optional lunch. The company confirms the entrance ticket details for each date.",
    duration_days: 1, duration_label_ar: "يوم واحد (حوالي 7 ساعات)", duration_label_en: "One day (about 7 hours)",
    price_adult: 900, price_child: 600, child_free_under_age: 4, deposit_percent: null,
    includes_ar: ["مواصلات مكيفة", "مرشد سياحي", "مياه شرب"],
    includes_en: ["Air-conditioned transport", "A tour guide", "Drinking water"],
    excludes_ar: ["تذاكر الدخول (تؤكدها الشركة)", "وجبة الغداء", "المصروفات الشخصية"],
    excludes_en: ["Entrance tickets (confirmed by the company)", "Lunch", "Personal expenses"],
    bring_ar: ["حذاء مريح", "قبعة وواقي شمس", "مياه إضافية"],
    bring_en: ["Comfortable shoes", "A hat and sunscreen", "Extra water"],
    seo_title_ar: "جولة سقارة وممفيس", seo_title_en: "Saqqara and Memphis Tour",
    seo_description_ar: "جولة ليوم واحد في سقارة وممفيس مع مرشد.",
    seo_description_en: "A one-day tour of Saqqara and Memphis with a guide.",
    images: [],
    itinerary: [
      [1, "08:30", "التجمع والتحرك", "Meet and depart", "نتحرك من القاهرة والجيزة إلى سقارة.", "We leave Cairo and Giza for Saqqara."],
      [1, "10:00", "سقارة", "Saqqara", "زيارة هرم زوسر المدرج مع المرشد.", "A guided visit to the Step Pyramid of Djoser."],
      [1, "13:00", "ممفيس", "Memphis", "زيارة متحف ممفيس المفتوح.", "A visit to the Memphis open-air museum."],
      [1, "15:00", "العودة", "Return", "نعود إلى نقاط التحرك.", "We return to the pickup points."],
    ],
    pickups: [[P_CAIRO, "08:30", 0], [P_GIZA, "09:00", 0]],
    extras: [["وجبة غداء", "Lunch meal", 140, true], ["مرشد خاص للمجموعة", "Private guide for your group", 400, false]],
    departures: [["2026-11-13", null, 25, null], ["2026-11-27", null, 25, null], ["2026-12-11", null, 25, null]],
  },
];

export const trips = tripSpecs.map((t) => ({
  id: uid("a4", t.n), slug: t.slug, type_id: uid("a2", t.type), destination_id: uid("a1", t.destination),
  title_ar: t.title_ar, title_en: t.title_en, summary_ar: t.summary_ar, summary_en: t.summary_en,
  description_ar: t.description_ar, description_en: t.description_en,
  duration_days: t.duration_days, duration_label_ar: t.duration_label_ar, duration_label_en: t.duration_label_en,
  price_adult: t.price_adult, price_child: t.price_child, child_free_under_age: t.child_free_under_age, deposit_percent: t.deposit_percent,
  includes_ar: t.includes_ar, includes_en: t.includes_en, excludes_ar: t.excludes_ar, excludes_en: t.excludes_en,
  what_to_bring_ar: t.bring_ar, what_to_bring_en: t.bring_en,
  cancellation_note_ar: SAMPLE_CANCELLATION_AR, cancellation_note_en: SAMPLE_CANCELLATION_EN,
  seo_title_ar: t.seo_title_ar, seo_title_en: t.seo_title_en, seo_description_ar: t.seo_description_ar, seo_description_en: t.seo_description_en,
  is_featured: t.featured, is_active: true, is_demo: true,
}));

export const trip_images = tripSpecs.flatMap((t) =>
  t.images.map(([url, alt_ar, alt_en], i) => ({
    id: uid("a5", t.n * 10 + i + 1), trip_id: uid("a4", t.n), url, alt_ar, alt_en,
    is_illustrative: true, credit: PHOTO_CREDIT, sort_order: i, is_cover: i === 0, is_demo: true,
  })),
);

export const trip_itinerary_items = tripSpecs.flatMap((t) =>
  t.itinerary.map(([day, time, title_ar, title_en, description_ar, description_en], i) => ({
    id: uid("a6", t.n * 100 + i + 1), trip_id: uid("a4", t.n), day_number: day, start_time: time,
    title_ar, title_en, description_ar, description_en, sort_order: i, is_demo: true,
  })),
);

export const trip_pickups = tripSpecs.flatMap((t) =>
  t.pickups.map(([pickup, time, extra], i) => ({
    id: uid("a7", t.n * 10 + i + 1), trip_id: uid("a4", t.n), pickup_point_id: pickup,
    departure_time: time, extra_price: extra, sort_order: i, is_demo: true,
  })),
);

export const trip_departures = tripSpecs.flatMap((t) =>
  t.departures.map(([date, end, capacity, override], i) => ({
    id: uid("a8", t.n * 10 + i + 1), trip_id: uid("a4", t.n), departure_date: date, end_date: end,
    capacity, seats_reserved: 0, price_adult_override: override, price_child_override: null, status: "open", is_demo: true,
  })),
);

export const trip_extras = tripSpecs.flatMap((t) =>
  t.extras.map(([name_ar, name_en, price, per_person], i) => ({
    id: uid("a9", t.n * 10 + i + 1), trip_id: uid("a4", t.n), name_ar, name_en, price, per_person, sort_order: i, is_active: true, is_demo: true,
  })),
);

// ---------------------------------------------------------------------------
// FAQ categories and FAQs (examples; no numbers that live in settings are hard-coded)
// ---------------------------------------------------------------------------
export const faq_categories = [
  { id: uid("b6", 1), slug: "booking", name_ar: "الحجز", name_en: "Booking", sort_order: 10, is_active: true, is_demo: true },
  { id: uid("b6", 2), slug: "payment", name_ar: "الدفع", name_en: "Payment", sort_order: 20, is_active: true, is_demo: true },
  { id: uid("b6", 3), slug: "cancellation", name_ar: "الإلغاء", name_en: "Cancellation", sort_order: 30, is_active: true, is_demo: true },
  { id: uid("b6", 4), slug: "children", name_ar: "الأطفال", name_en: "Children", sort_order: 40, is_active: true, is_demo: true },
  { id: uid("b6", 5), slug: "transport", name_ar: "المواصلات", name_en: "Transport", sort_order: 50, is_active: true, is_demo: true },
];

export const faqs = [
  {
    id: uid("b7", 1), category_id: uid("b6", 1), trip_type_id: null,
    question_ar: "كيف أحجز رحلة؟", question_en: "How do I book a trip?",
    answer_ar: "أرسل طلب حجز من الموقع أو افتح رسالة واتساب جاهزة. في الحالتين يُسجَّل طلبك برقم حجز ويتواصل معك فريقنا للتأكيد.",
    answer_en: "Send a booking request from the website or open a ready-made WhatsApp message. Either way your request gets a booking number and our team contacts you to confirm.",
    sort_order: 10, is_active: true, is_demo: true,
  },
  {
    id: uid("b7", 2), category_id: uid("b6", 1), trip_type_id: null,
    question_ar: "هل أحتاج إلى حساب للحجز؟", question_en: "Do I need an account to book?",
    answer_ar: "لا. يكفي أن تكتب اسمك ورقم موبايل مصري.",
    answer_en: "No. You only need your name and an Egyptian mobile number.",
    sort_order: 20, is_active: true, is_demo: true,
  },
  {
    id: uid("b7", 3), category_id: uid("b6", 2), trip_type_id: null,
    question_ar: "كيف أدفع العربون؟", question_en: "How do I pay the deposit?",
    answer_ar: "الدفع يدوي حاليًا. بعد تأكيد الأماكن نرسل لك طرق الدفع المتاحة، مثل إنستاباي أو محفظة إلكترونية، أو الدفع نقدًا عند التحرك حيث يتفق على ذلك.",
    answer_en: "Payment is manual for now. Once we confirm your seats we send you the available ways to pay, such as InstaPay or a mobile wallet, or cash at departure where agreed.",
    sort_order: 10, is_active: true, is_demo: true,
  },
  {
    id: uid("b7", 4), category_id: uid("b6", 2), trip_type_id: null,
    question_ar: "هل تُحجز الأماكن أثناء الدفع؟", question_en: "Are my seats held while I pay?",
    answer_ar: "نعم، تُحجز الأماكن مؤقتًا بعد إرسال الطلب. إذا لم يُدفع العربون خلال مدة الحجز يُلغى الطلب وتعود الأماكن للبيع.",
    answer_en: "Yes. Seats are held temporarily after you send your request. If the deposit is not paid within the hold time, the request is cancelled and the seats go back on sale.",
    sort_order: 20, is_active: true, is_demo: true,
  },
  {
    id: uid("b7", 5), category_id: uid("b6", 3), trip_type_id: null,
    question_ar: "ما سياسة الإلغاء؟", question_en: "What is the cancellation policy?",
    answer_ar: "تظهر شروط الإلغاء في صفحة كل رحلة وفي صفحة سياسة الإلغاء والاسترجاع.",
    answer_en: "The cancellation terms are shown on each trip page and on the cancellation and refund policy page.",
    sort_order: 10, is_active: true, is_demo: true,
  },
  {
    id: uid("b7", 6), category_id: uid("b6", 4), trip_type_id: null,
    question_ar: "هل يدفع الأطفال؟", question_en: "Do children pay?",
    answer_ar: "تحدد كل رحلة السن الذي يسافر تحته الطفل مجانًا، ويظهر في صفحة الرحلة.",
    answer_en: "Each trip sets the age under which children travel free, and it is shown on the trip page.",
    sort_order: 10, is_active: true, is_demo: true,
  },
  {
    id: uid("b7", 7), category_id: uid("b6", 5), trip_type_id: null,
    question_ar: "من أين تتحرك الرحلة؟", question_en: "Where does the trip leave from?",
    answer_ar: "تعرض كل رحلة نقاط التحرك ومواعيدها، وتختار النقطة الأنسب لك أثناء الحجز.",
    answer_en: "Each trip lists its pickup points and times, and you choose the one that suits you when booking.",
    sort_order: 10, is_active: true, is_demo: true,
  },
];

// ---------------------------------------------------------------------------
// Content pages, sections, items (owner-editable copy)
// ---------------------------------------------------------------------------
export const content_pages = [
  { id: uid("b2", 1), page_key: "home", title_ar: "الرئيسية", title_en: "Home", seo_title_ar: "سافر مع عبدالله | رحلات داخل مصر", seo_title_en: "Travel with Abdallah | Trips inside Egypt", seo_description_ar: "رحلات داي يوز ويخوت وباقات إقامة ورحلات معالم داخل مصر.", seo_description_en: "Day-use trips, yacht trips, resort packages and sightseeing days inside Egypt.", og_media_id: null, is_published: true, is_demo: true },
  { id: uid("b2", 2), page_key: "about", title_ar: "عن عبدالله", title_en: "About Abdallah", seo_title_ar: "عن عبدالله", seo_title_en: "About Abdallah", seo_description_ar: "تعرف على قصة سافر مع عبدالله.", seo_description_en: "Learn the story behind Travel with Abdallah.", og_media_id: null, is_published: true, is_demo: true },
  { id: uid("b2", 3), page_key: "groups", title_ar: "رحلات جماعية وشركات", title_en: "Group and corporate trips", seo_title_ar: "رحلات جماعية وشركات", seo_title_en: "Group and Corporate Trips", seo_description_ar: "رحلات للشركات والمدارس والجامعات والعائلات.", seo_description_en: "Trips for companies, schools, universities and families.", og_media_id: null, is_published: true, is_demo: true },
  { id: uid("b2", 4), page_key: "contact", title_ar: "تواصل معنا", title_en: "Contact us", seo_title_ar: "تواصل معنا", seo_title_en: "Contact Us", seo_description_ar: "تواصل معنا عبر واتساب أو التليفون أو نموذج الرسالة.", seo_description_en: "Reach us on WhatsApp, by phone or with the message form.", og_media_id: null, is_published: true, is_demo: true },
  { id: uid("b2", 5), page_key: "policy-cancellation", title_ar: "سياسة الإلغاء والاسترجاع", title_en: "Cancellation and refund policy", seo_title_ar: "سياسة الإلغاء والاسترجاع", seo_title_en: "Cancellation and Refund Policy", seo_description_ar: null, seo_description_en: null, og_media_id: null, is_published: false, is_demo: true },
  { id: uid("b2", 6), page_key: "policy-privacy", title_ar: "سياسة الخصوصية", title_en: "Privacy policy", seo_title_ar: "سياسة الخصوصية", seo_title_en: "Privacy Policy", seo_description_ar: null, seo_description_en: null, og_media_id: null, is_published: false, is_demo: true },
  { id: uid("b2", 7), page_key: "policy-terms", title_ar: "الشروط والأحكام", title_en: "Terms and conditions", seo_title_ar: "الشروط والأحكام", seo_title_en: "Terms and Conditions", seo_description_ar: null, seo_description_en: null, og_media_id: null, is_published: false, is_demo: true },
];

const POLICY_DRAFT_AR = "هذه مسودة تجريبية غير منشورة. يكتب صاحب الشركة النص النهائي ويراجعه قانونيًا قبل نشر هذه الصفحة.";
const POLICY_DRAFT_EN = "This is an unpublished demo draft. The owner writes the final text and has it reviewed legally before this page is published.";

export const content_sections = [
  { id: uid("b3", 1), page_id: uid("b2", 1), section_key: "hero", kind: "hero", eyebrow_ar: "رحلات داخل مصر", eyebrow_en: "Trips inside Egypt", title_ar: "اكتشف مصر مع عبدالله", title_en: "Discover Egypt with Abdallah", body_ar: "رحلات داي يوز ويخوت وباقات إقامة ومعالم، منظمة بهدوء وبأسعار واضحة.", body_en: "Day-use trips, yacht days, stay packages and sightseeing tours, organised calmly with clear prices.", cta_label_ar: "تصفح الرحلات", cta_label_en: "Browse trips", cta_url: "/trips", media_id: null, sort_order: 10, is_visible: true, is_demo: true },
  { id: uid("b3", 2), page_id: uid("b2", 1), section_key: "why-us", kind: "feature_list", eyebrow_ar: "لماذا نحن", eyebrow_en: "Why us", title_ar: "لماذا تسافر مع عبدالله", title_en: "Why travel with Abdallah", body_ar: null, body_en: null, cta_label_ar: null, cta_label_en: null, cta_url: null, media_id: null, sort_order: 20, is_visible: true, is_demo: true },
  { id: uid("b3", 3), page_id: uid("b2", 1), section_key: "groups-teaser", kind: "cta", eyebrow_ar: null, eyebrow_en: null, title_ar: "رحلة لمجموعتك؟", title_en: "A trip for your group?", body_ar: "نجهز رحلات للشركات والمدارس والجامعات والعائلات.", body_en: "We organise trips for companies, schools, universities and families.", cta_label_ar: "اطلب عرض سعر", cta_label_en: "Request a quote", cta_url: "/groups", media_id: null, sort_order: 30, is_visible: true, is_demo: true },
  { id: uid("b3", 4), page_id: uid("b2", 2), section_key: "story", kind: "text", eyebrow_ar: null, eyebrow_en: null, title_ar: "قصتنا", title_en: "Our story", body_ar: "نص تجريبي: يكتب صاحب الشركة قصة عبدالله ويضيف صورته قبل الإطلاق.", body_en: "Sample text: the owner writes Abdallah's story and adds his photo before launch.", cta_label_ar: null, cta_label_en: null, cta_url: null, media_id: null, sort_order: 10, is_visible: true, is_demo: true },
  { id: uid("b3", 5), page_id: uid("b2", 3), section_key: "benefits", kind: "feature_list", eyebrow_ar: null, eyebrow_en: null, title_ar: "الحجز الجماعي", title_en: "Group booking", body_ar: "نجهز برنامجًا وسعرًا مناسبين لحجم مجموعتك.", body_en: "We prepare a programme and a price that fit the size of your group.", cta_label_ar: "تواصل معنا", cta_label_en: "Get in touch", cta_url: "/contact", media_id: null, sort_order: 10, is_visible: true, is_demo: true },
  { id: uid("b3", 6), page_id: uid("b2", 4), section_key: "intro", kind: "text", eyebrow_ar: null, eyebrow_en: null, title_ar: "يسعدنا سماعك", title_en: "We would love to hear from you", body_ar: "تواصل معنا عبر واتساب أو التليفون أو نموذج الرسالة، وسنرد في أقرب وقت.", body_en: "Reach us on WhatsApp, by phone or with the message form, and we will reply as soon as we can.", cta_label_ar: null, cta_label_en: null, cta_url: null, media_id: null, sort_order: 10, is_visible: true, is_demo: true },
  { id: uid("b3", 7), page_id: uid("b2", 5), section_key: "body", kind: "text", eyebrow_ar: null, eyebrow_en: null, title_ar: null, title_en: null, body_ar: POLICY_DRAFT_AR, body_en: POLICY_DRAFT_EN, cta_label_ar: null, cta_label_en: null, cta_url: null, media_id: null, sort_order: 10, is_visible: true, is_demo: true },
  { id: uid("b3", 8), page_id: uid("b2", 6), section_key: "body", kind: "text", eyebrow_ar: null, eyebrow_en: null, title_ar: null, title_en: null, body_ar: POLICY_DRAFT_AR, body_en: POLICY_DRAFT_EN, cta_label_ar: null, cta_label_en: null, cta_url: null, media_id: null, sort_order: 10, is_visible: true, is_demo: true },
  { id: uid("b3", 9), page_id: uid("b2", 7), section_key: "body", kind: "text", eyebrow_ar: null, eyebrow_en: null, title_ar: null, title_en: null, body_ar: POLICY_DRAFT_AR, body_en: POLICY_DRAFT_EN, cta_label_ar: null, cta_label_en: null, cta_url: null, media_id: null, sort_order: 10, is_visible: true, is_demo: true },
];

export const content_items = [
  { id: uid("b4", 1), section_id: uid("b3", 2), icon_key: "tag", title_ar: "أسعار واضحة قبل الحجز", title_en: "Clear prices before you book", body_ar: "ترى سعر البالغ والطفل والإضافات قبل إرسال الطلب.", body_en: "You see the adult, child and add-on prices before you send a request.", url: null, sort_order: 10, is_visible: true, is_demo: true },
  { id: uid("b4", 2), section_id: uid("b3", 2), icon_key: "map-pin", title_ar: "اختر مكان التحرك", title_en: "Choose your pickup point", body_ar: "نقاط تحرك في القاهرة والجيزة والفيوم حسب الرحلة.", body_en: "Pickup points in Cairo, Giza and Fayoum, depending on the trip.", url: null, sort_order: 20, is_visible: true, is_demo: true },
  { id: uid("b4", 3), section_id: uid("b3", 2), icon_key: "message-circle", title_ar: "من الموقع أو واتساب", title_en: "From the site or WhatsApp", body_ar: "أرسل طلب حجز من الموقع أو برسالة واتساب جاهزة.", body_en: "Send a booking request from the website or with a ready-made WhatsApp message.", url: null, sort_order: 30, is_visible: true, is_demo: true },
  { id: uid("b4", 4), section_id: uid("b3", 2), icon_key: "languages", title_ar: "بالعربية والإنجليزية", title_en: "In Arabic and English", body_ar: "الموقع والحجز والرسائل بلغتك.", body_en: "The site, the booking and the messages are in your language.", url: null, sort_order: 40, is_visible: true, is_demo: true },
  { id: uid("b4", 5), section_id: uid("b3", 5), icon_key: "building", title_ar: "شركات", title_en: "Companies", body_ar: "رحلات لفرق العمل والمناسبات.", body_en: "Trips for teams and company events.", url: null, sort_order: 10, is_visible: true, is_demo: true },
  { id: uid("b4", 6), section_id: uid("b3", 5), icon_key: "graduation-cap", title_ar: "مدارس وجامعات", title_en: "Schools and universities", body_ar: "رحلات تعليمية وترفيهية للطلاب.", body_en: "Educational and fun trips for students.", url: null, sort_order: 20, is_visible: true, is_demo: true },
  { id: uid("b4", 7), section_id: uid("b3", 5), icon_key: "users", title_ar: "عائلات", title_en: "Families", body_ar: "رحلات مريحة للعائلات الكبيرة.", body_en: "Comfortable trips for larger families.", url: null, sort_order: 30, is_visible: true, is_demo: true },
];

// ---------------------------------------------------------------------------
// Navigation (top-level links only; type and destination dropdowns are generated from the
// trip_types / destinations tables by the front end in step 2).
// ---------------------------------------------------------------------------
const nav = (n, placement, label_ar, label_en, href, sort) => ({
  id: uid("b5", n), placement, parent_id: null, label_ar, label_en, href, sort_order: sort, is_visible: placement !== "footer_policies", open_in_new_tab: false, is_demo: true,
});
export const navigation_items = [
  nav(1, "header", "الرحلات", "Trips", "/trips", 10),
  nav(2, "header", "العروض", "Offers", "/offers", 20),
  nav(3, "header", "رحلات جماعية", "Group trips", "/groups", 30),
  nav(4, "header", "دليل السفر", "Travel guide", "/blog", 40),
  nav(5, "header", "من نحن", "About us", "/about", 50),
  nav(6, "footer_links", "الرحلات", "Trips", "/trips", 10),
  nav(7, "footer_links", "العروض", "Offers", "/offers", 20),
  nav(8, "footer_links", "رحلات جماعية", "Group trips", "/groups", 30),
  nav(9, "footer_links", "دليل السفر", "Travel guide", "/blog", 40),
  nav(10, "footer_links", "الأسئلة الشائعة", "FAQ", "/faq", 50),
  nav(11, "footer_links", "تواصل معنا", "Contact us", "/contact", 60),
  nav(12, "footer_policies", "سياسة الإلغاء والاسترجاع", "Cancellation and refund policy", "/policies/cancellation", 10),
  nav(13, "footer_policies", "سياسة الخصوصية", "Privacy policy", "/policies/privacy", 20),
  nav(14, "footer_policies", "الشروط والأحكام", "Terms and conditions", "/policies/terms", 30),
];

// ---------------------------------------------------------------------------
// WhatsApp message templates (spec section 5), owner-editable in both languages
// ---------------------------------------------------------------------------
export const message_templates = [
  {
    id: uid("b8", 1), key: "whatsapp.booking_request", channel: "whatsapp",
    label_ar: "طلب حجز من العميل", label_en: "Booking request from the customer",
    body_ar: "أهلاً، عايز أحجز:\nالرحلة: {trip_name}\nالموعد: {date}\nالتحرك من: {pickup}\nالعدد: {adults} بالغ + {children} طفل\nالإجمالي: {total} جنيه\nرقم الطلب: {ref}",
    body_en: "Hello, I'd like to book:\nTrip: {trip_name}\nDate: {date}\nPickup: {pickup}\nGuests: {adults} adults + {children} children\nTotal: EGP {total}\nRequest number: {ref}",
    placeholders: ["trip_name", "date", "pickup", "adults", "children", "total", "ref"], sort_order: 10, is_active: true, is_demo: true,
  },
  {
    id: uid("b8", 2), key: "whatsapp.booking_confirmed", channel: "whatsapp",
    label_ar: "تأكيد الحجز للعميل", label_en: "Booking confirmation to the customer",
    body_ar: "أهلاً {customer_name}، تم تأكيد حجزك في {trip_name} يوم {date}. رقم الحجز: {ref}. نتمنى لك رحلة سعيدة.",
    body_en: "Hello {customer_name}, your booking for {trip_name} on {date} is confirmed. Booking number: {ref}. We wish you a great trip.",
    placeholders: ["customer_name", "trip_name", "date", "ref"], sort_order: 20, is_active: true, is_demo: true,
  },
  {
    id: uid("b8", 3), key: "whatsapp.payment_instructions", channel: "whatsapp",
    label_ar: "طريقة دفع العربون", label_en: "Deposit payment instructions",
    body_ar: "أهلاً {customer_name}، الأماكن متاحة في {trip_name} يوم {date}. لتأكيد الحجز برجاء دفع العربون {deposit_amount} جنيه خلال {hold_hours} ساعة. {payment_details} رقم الحجز: {ref}",
    body_en: "Hello {customer_name}, seats are available on {trip_name} on {date}. To confirm your booking please pay the EGP {deposit_amount} deposit within {hold_hours} hours. {payment_details} Booking number: {ref}",
    placeholders: ["customer_name", "trip_name", "date", "deposit_amount", "hold_hours", "payment_details", "ref"], sort_order: 30, is_active: true, is_demo: true,
  },
  {
    id: uid("b8", 4), key: "whatsapp.trip_reminder", channel: "whatsapp",
    label_ar: "تذكير قبل الرحلة", label_en: "Reminder before the trip",
    body_ar: "أهلاً {customer_name}، تذكير برحلة {trip_name} يوم {date}. التحرك من {pickup} الساعة {pickup_time}. رقم الحجز: {ref}",
    body_en: "Hello {customer_name}, a reminder about {trip_name} on {date}. We leave from {pickup} at {pickup_time}. Booking number: {ref}",
    placeholders: ["customer_name", "trip_name", "date", "pickup", "pickup_time", "ref"], sort_order: 40, is_active: true, is_demo: true,
  },
  {
    id: uid("b8", 5), key: "whatsapp.review_request", channel: "whatsapp",
    label_ar: "طلب تقييم بعد الرحلة", label_en: "Review request after the trip",
    body_ar: "أهلاً {customer_name}، نتمنى أن تكون استمتعت برحلة {trip_name}. يسعدنا أن تشاركنا رأيك.",
    body_en: "Hello {customer_name}, we hope you enjoyed {trip_name}. We would love to hear what you thought.",
    placeholders: ["customer_name", "trip_name"], sort_order: 50, is_active: true, is_demo: true,
  },
  {
    id: uid("b8", 6), key: "email.booking_received_customer", channel: "email",
    label_ar: "استلام طلب الحجز للعميل", label_en: "Booking request received by customer",
    body_ar: "مرحبًا {customer_name}، استلمنا طلبك {ref} لرحلة {trip_name} يوم {date}. الإجمالي {total} جنيه والعربون المقترح {deposit} جنيه.",
    body_en: "Hello {customer_name}, we received request {ref} for {trip_name} on {date}. The total is EGP {total}, with a requested deposit of EGP {deposit}.",
    placeholders: ["customer_name", "ref", "trip_name", "date", "total", "deposit"], sort_order: 60, is_active: true, is_demo: true,
  },
  {
    id: uid("b8", 7), key: "email.booking_new_admin", channel: "email",
    label_ar: "حجز جديد للإدارة", label_en: "New booking for the team",
    body_ar: "طلب جديد {ref} للرحلة {trip_name} بتاريخ {date}، من {pickup}. العميل {customer_name}، الهاتف {phone}، البريد {email}. المسافرون: {adults} بالغ و{children} طفل و{free_children} طفل مجاني. الإجمالي {total} جنيه، المصدر {source}.",
    body_en: "New request {ref} for {trip_name} on {date}, departing from {pickup}. Customer: {customer_name}; phone: {phone}; email: {email}. Travellers: {adults} adults, {children} children, {free_children} free children. Total: EGP {total}; source: {source}.",
    placeholders: ["ref", "trip_name", "date", "pickup", "customer_name", "phone", "email", "adults", "children", "free_children", "total", "source"], sort_order: 70, is_active: true, is_demo: true,
  },
  {
    id: uid("b8", 8), key: "email.inquiry_new_admin", channel: "email",
    label_ar: "طلب تواصل جديد للإدارة", label_en: "New inquiry for the team",
    body_ar: "طلب {kind} جديد من {name}، الهاتف {phone}، البريد {email}، الجهة {organization}، العدد {people}، التاريخ {date}. الرسالة: {message}",
    body_en: "New {kind} request from {name}; phone: {phone}; email: {email}; organisation: {organization}; group size: {people}; preferred date: {date}. Message: {message}",
    placeholders: ["kind", "name", "phone", "email", "organization", "people", "date", "message"], sort_order: 80, is_active: true, is_demo: true,
  },
  {
    id: uid("b8", 9), key: "whatsapp.booking_cancelled", channel: "whatsapp",
    label_ar: "إلغاء الحجز للعميل", label_en: "Booking cancellation to the customer",
    body_ar: "أهلاً {customer_name}، تم إلغاء حجز {trip_name} يوم {date}. رقم الحجز: {ref}. لو محتاج مساعدة، كلمنا في أي وقت.",
    body_en: "Hello {customer_name}, your booking for {trip_name} on {date} has been cancelled. Booking number: {ref}. If you need any help, please get in touch.",
    placeholders: ["customer_name", "trip_name", "date", "ref"], sort_order: 90, is_active: true, is_demo: true,
  },
  {
    id: uid("b8", 10), key: "email.booking_status_awaiting_payment", channel: "email",
    label_ar: "بيانات دفع الحجز للعميل", label_en: "Booking payment details for the customer",
    body_ar: "أهلاً {customer_name}، الأماكن متاحة لرحلة {trip_name} يوم {date}. لتأكيد حجزك {ref}، برجاء دفع العربون {deposit_amount} جنيه خلال {hold_hours} ساعة.\nبيانات الدفع:\n{payment_details}\nتابع حجزك: {tracking_url}",
    body_en: "Hello {customer_name}, seats are available for {trip_name} on {date}. To confirm booking {ref}, please pay the EGP {deposit_amount} deposit within {hold_hours} hours.\nPayment details:\n{payment_details}\nTrack your booking: {tracking_url}",
    placeholders: ["customer_name", "ref", "trip_name", "date", "deposit_amount", "hold_hours", "payment_details", "tracking_url"], sort_order: 100, is_active: true, is_demo: true,
  },
  {
    id: uid("b8", 11), key: "email.booking_status_confirmed", channel: "email",
    label_ar: "تأكيد الحجز للعميل", label_en: "Booking confirmation for the customer",
    body_ar: "أهلاً {customer_name}، تم تأكيد حجزك {ref} لرحلة {trip_name} يوم {date}. التحرك من {pickup} الساعة {pickup_time}.\nتابع حجزك: {tracking_url}",
    body_en: "Hello {customer_name}, booking {ref} for {trip_name} on {date} is confirmed. Pickup is from {pickup} at {pickup_time}.\nTrack your booking: {tracking_url}",
    placeholders: ["customer_name", "ref", "trip_name", "date", "pickup", "pickup_time", "tracking_url"], sort_order: 110, is_active: true, is_demo: true,
  },
  {
    id: uid("b8", 12), key: "email.booking_status_cancelled", channel: "email",
    label_ar: "إلغاء الحجز للعميل", label_en: "Booking cancellation for the customer",
    body_ar: "أهلاً {customer_name}، تم إلغاء حجزك {ref} لرحلة {trip_name} يوم {date}. لو محتاج مساعدة، كلمنا في أي وقت.\nتابع حالة الحجز: {tracking_url}",
    body_en: "Hello {customer_name}, booking {ref} for {trip_name} on {date} has been cancelled. If you need any help, please get in touch.\nView the booking status: {tracking_url}",
    placeholders: ["customer_name", "ref", "trip_name", "date", "tracking_url"], sort_order: 120, is_active: true, is_demo: true,
  },
];

// ---------------------------------------------------------------------------
// site_settings: generated from the registry (defaults), contact details stay NULL.
// ---------------------------------------------------------------------------
const mediaForSetting = {
  "branding.logo_icon": uid("b1", 1),
  "branding.logo_wordmark": uid("b1", 2),
  "branding.logo_light": uid("b1", 3),
};

export const site_settings = registry.map((def, index) => {
  const row = {
    key: def.key, group_key: def.group, value_type: def.type,
    value_text: null, value_ar: null, value_en: null, value_number: null, value_boolean: null, value_media_id: null,
    is_public: def.public, label_ar: def.label.ar, label_en: def.label.en, help_ar: def.help.ar, help_en: def.help.en,
    sort_order: (index + 1) * 10,
  };
  switch (def.type) {
    case "text": row.value_text = def.defaultValue; break;
    case "localized_text": row.value_ar = def.defaultValue.ar; row.value_en = def.defaultValue.en; break;
    case "number": row.value_number = def.defaultValue; break;
    case "boolean": row.value_boolean = def.defaultValue; break;
    case "media": row.value_media_id = mediaForSetting[def.key] ?? null; break;
    default: throw new Error(`Unknown setting type ${def.type}`);
  }
  return row;
});

// Step 2: bounded, owner-editable page sections and honest illustrative editorial content.
media_assets.push(...[
  [4, DESERT_PHOTO, "كثبان رملية — صورة توضيحية وليست لوجهة الرحلة", "Sand dunes — illustrative, not the trip destination"],
  [5, BEACH_PHOTO, "شاطئ — صورة توضيحية وليست لوجهة الرحلة", "A beach — illustrative, not the trip destination"],
  [6, YACHT_PHOTO, "يخت — صورة توضيحية وليست ليخت الرحلة", "A yacht — illustrative, not the trip vessel"],
].map(([n,url,ar,en]) => ({...media_assets[0],id:uid("b1",n),kind:"image",external_url:url,alt_ar:ar,alt_en:en,is_illustrative:true,credit:PHOTO_CREDIT,width:1200,height:800,is_demo:true})));
content_sections[0].title_ar = "مساحتك الأقرب لاكتشاف مصر";
content_sections[0].title_en = "Your invitation to discover Egypt";
content_sections[0].eyebrow_ar = "رحلات مصرية، بإيقاعك";
content_sections[0].eyebrow_en = "Egypt, at your own pace";
content_sections[0].media_id = uid("b1",4);
content_sections[1].sort_order=50; content_sections[2].sort_order=90;
const section=(n,page,key,kind,ar,en,sort,bodyAr=null,bodyEn=null,media=null)=>({...content_sections[1],id:uid("b3",n),page_id:uid("b2",page),section_key:key,kind,title_ar:ar,title_en:en,eyebrow_ar:null,eyebrow_en:null,body_ar:bodyAr,body_en:bodyEn,sort_order:sort,media_id:media});
content_sections.push(
 section(10,1,"upcoming","trip_list","قريبًا على الطريق","On the horizon",20),
 section(11,1,"types","type_list","اختر إيقاع رحلتك","Find your kind of escape",30),
 section(12,1,"destinations","destination_list","بين الرمل والبحر","Between sand and sea",40),
 section(13,1,"reviews","reviews","أصوات من رحلاتنا","Stories from our travellers",60),
 section(14,1,"journal","post_list","دفتر الرحلات","The travel journal",70),
 section(15,2,"values","feature_list","ما يهمنا في الرحلة","What matters on a journey",20),
 section(16,2,"photos","photo_list","إلهام للرحلة القادمة","Inspiration for the next journey",30,"صور مرجعية فقط لحين إضافة صور رحلاتنا الأصلية.","Visual references only, until original trip photographs are supplied.",uid("b1",5))
);
content_sections[3].body_ar="سافر مع عبدالله مشروع رحلات داخلية ناشئ في مصر. نعرض هنا خيارات ليوم مختلف بين الطبيعة والبحر ومعالم مصر.\n\nقصة عبدالله الشخصية وصورته سيضيفهما صاحب المشروع بنفسه قبل الإطلاق؛ لا نختلق تاريخًا أو أعداد مسافرين.";
content_sections[3].body_en="Travel with Abdallah is a new domestic travel project in Egypt. Here we explore possibilities for a different kind of day, between nature, the sea and Egypt’s landmarks.\n\nThe owner will add Abdallah’s personal story and portrait before launch; we do not invent a company history or traveller numbers.";
content_sections[5].body_ar="لديك سؤال أو فكرة لرحلة؟ ستظهر قنوات التواصل الرسمية هنا عندما يضيفها المالك. في وضع DEMO لا يُرسل النموذج طلبك ولا يحفظه؛ عند تهيئة الخدمة يصل الطلب للفريق للمتابعة.";
content_sections[5].body_en="Have a question or a trip in mind? Official contact channels will appear here when the owner adds them. In DEMO mode, the form does not send or save requests; with the service configured, inquiries reach the team for follow-up.";
content_items[2].title_ar="تفاصيل قبل القرار";content_items[2].title_en="Details before decisions";content_items[2].body_ar="تصفح البرنامج والمواعيد والأسعار قبل اختيار رحلتك. في وضع DEMO لا يمكن حفظ طلب حجز.";content_items[2].body_en="Browse the itinerary, dates and prices before choosing your trip. Booking requests cannot be saved in DEMO mode.";
content_items.push(...[
 [8,"وضوح التفاصيل","Clarity in the details","نوضح البرنامج والسعر وما يشمله كل اختيار.","We explain each itinerary, its price and what is included."],
 [9,"مساحة للاكتشاف","Room to discover","اختيارات بين الطبيعة والبحر ومعالم مصر، بحسب وقتك.","Choices between nature, the sea and Egypt’s landmarks, shaped around your time."],
 [10,"معلومات صادقة","Honest information","نميّز الصور التوضيحية والبيانات التجريبية عن المحتوى الفعلي.","We distinguish illustrative images and sample data from real content."],
].map(([n,ar,en,bodyAr,bodyEn],i)=>({...content_items[0],id:uid("b4",n),section_id:uid("b3",15),title_ar:ar,title_en:en,body_ar:bodyAr,body_en:bodyEn,sort_order:(i+1)*10})));
navigation_items.push(nav(15,"header","الوجهات","Destinations","/destinations",15));
for(const type of trip_types)faqs.push({...faqs[6],id:uid("b7",10+type.sort_order),trip_type_id:type.id,question_ar:`أين أجد تفاصيل ${type.name_ar}؟`,question_en:`Where can I find details of ${type.name_en.toLowerCase()}?`,answer_ar:"في صفحة كل رحلة تجد البرنامج والسعر والمواعيد وما يشمله السعر. هذه بيانات DEMO توضيحية ولا يمكن حفظ طلب حجز.",answer_en:"Each trip page lists its itinerary, prices, dates and inclusions. This DEMO data is illustrative and booking requests cannot be saved."});
// Keep DEMO FAQs explicit without implying that the booking feature is a future step.
for(const i of [0,2,3]){faqs[i].answer_ar="هذه نسخة DEMO ببيانات توضيحية. لا تُحفظ طلبات الحجز أو المدفوعات ولا تُثبت الأماكن في هذا الوضع.";faqs[i].answer_en="This is a DEMO with illustrative data. Booking requests and payments are not saved, and seats are not held in this mode.";}
export const blog_posts=[
 {id:uid("c1",1),slug:"fayoum-day-trip-notes",title_ar:"الفيوم في يوم: اترك مساحة للهدوء",title_en:"Fayoum in a day: leave room to slow down",excerpt_ar:"أفكار بسيطة للاستعداد ليوم بين البحيرة والصحراء.",excerpt_en:"Simple ways to prepare for a day between the lake and the desert.",body_ar:"ابدأ بمراجعة برنامج الرحلة ونقطة التحرك، واترك في حقيبتك مساحة للماء وقبعة وحذاء مريح.\n\nفي المناطق الطبيعية، احترم تعليمات المحمية ولا تترك مخلفات. تختلف تفاصيل الزيارة حسب الطقس والبرنامج المعتمد.\n\nهذه ملاحظات إرشادية للمعاينة، وليست تأكيدًا لبرنامج أو خدمة متاحة للحجز.",body_en:"Start by checking the itinerary and pickup point, and make room in your bag for water, a hat and comfortable shoes.\n\nIn natural areas, follow the protected area’s rules and leave no litter. Visit details depend on the weather and the approved programme.\n\nThese are editorial preview notes, not a confirmation of an itinerary or a service available to book.",cover_image_url:DESERT_PHOTO,cover_image_alt_ar:"كثبان توضيحية وليست صورة للفيوم",cover_image_alt_en:"Illustrative dunes, not a photograph of Fayoum",destination_id:uid("a1",1),trip_id:uid("a4",1),seo_title_ar:null,seo_title_en:null,seo_description_ar:null,seo_description_en:null,is_published:true,published_at:"2026-10-01T09:00:00Z",is_demo:true},
 {id:uid("c1",2),slug:"what-to-pack-for-a-yacht-day",title_ar:"حقيبة خفيفة ليوم على البحر",title_en:"Pack light for a day at sea",excerpt_ar:"منشفة وواقي شمس، وتفاصيل صغيرة تجعل اليوم أسهل.",excerpt_en:"A towel, sunscreen and a few small details that make the day easier.",body_ar:"راجع ما تتضمنه الرحلة قبل تجهيز حقيبتك. خذ منشفة وواقي شمس وملابس للتغيير، واحفظ أغراضك في حقيبة مقاومة للماء.\n\nاتبع تعليمات المشرف والطاقم، واسأل عن متطلبات السباحة قبل النزول إلى الماء. حالة البحر قد تغير البرنامج.\n\nالصورة توضيحية وليست لليخت المستخدم. تفاصيل الرحلات المعروضة أمثلة لحين اعتماد المالك.",body_en:"Check what the trip includes before packing. Bring a towel, sunscreen and a change of clothes, and keep your belongings in a water-resistant bag.\n\nFollow the supervisor’s and crew’s instructions, and check swimming requirements before entering the water. Sea conditions may change the programme.\n\nThe image is illustrative, not the vessel used. Listed trip details are samples pending owner approval.",cover_image_url:YACHT_PHOTO,cover_image_alt_ar:"يخت توضيحي وليس يخت الرحلة",cover_image_alt_en:"An illustrative yacht, not the trip vessel",destination_id:uid("a1",2),trip_id:uid("a4",3),seo_title_ar:null,seo_title_en:null,seo_description_ar:null,seo_description_en:null,is_published:true,published_at:"2026-10-05T09:00:00Z",is_demo:true}
];
export const offers=[{id:uid("c2",1),trip_id:uid("a4",1),label_ar:"عرض تجريبي لاكتشاف الفيوم",label_en:"Sample Fayoum discovery offer",discount_percent:10,starts_at:"2026-10-01T00:00:00Z",ends_at:"2026-12-01T00:00:00Z",is_active:true,is_demo:true}];

/** Tables in dependency order with their conflict targets (used by the SQL generator). */
export const seedTables = [
  { table: "media_assets", rows: media_assets, conflict: "id" },
  { table: "destinations", rows: destinations, conflict: "id" },
  { table: "trip_types", rows: trip_types, conflict: "id" },
  { table: "pickup_points", rows: pickup_points, conflict: "id" },
  { table: "trips", rows: trips, conflict: "id" },
  { table: "trip_images", rows: trip_images, conflict: "id" },
  { table: "trip_itinerary_items", rows: trip_itinerary_items, conflict: "id" },
  { table: "trip_pickups", rows: trip_pickups, conflict: "id" },
  { table: "trip_departures", rows: trip_departures, conflict: "id" },
  { table: "trip_extras", rows: trip_extras, conflict: "id" },
  { table: "faq_categories", rows: faq_categories, conflict: "id" },
  { table: "faqs", rows: faqs, conflict: "id" },
  { table: "content_pages", rows: content_pages, conflict: "id" },
  { table: "content_sections", rows: content_sections, conflict: "id" },
  { table: "content_items", rows: content_items, conflict: "id" },
  { table: "navigation_items", rows: navigation_items, conflict: "id" },
  { table: "message_templates", rows: message_templates, conflict: "id" },
  { table: "site_settings", rows: site_settings, conflict: "key" },
  { table: "blog_posts", rows: blog_posts, conflict: "id" },
  { table: "offers", rows: offers, conflict: "id" },
];
