import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { seedTables } from '../supabase/seed/demo-data.mjs';
import { emptyTables, publicCatalog, displayPrice, upcoming } from '../lib/public/catalog.ts';
import { resolveSettings } from '../lib/content/settings.ts';
import { resolvePageSeo, canonicalTypePath } from '../lib/seo/metadata.ts';
import { buildSitemapEntries } from '../lib/seo/sitemap.ts';
import { buildStructuredData, serializeJsonLd, visibleFaqs } from '../lib/seo/structured-data.ts';
import { allowedOgImageUrl, fetchBoundedOgImage } from '../lib/seo/og-security.ts';
import { sanitizeOgBidiControls } from '../lib/seo/og-text.ts';
import { configureAnalytics, createSuccessEventGate, disableAnalytics, trackAnalytics } from '../lib/analytics/events.ts';
import { read } from './helpers.mjs';

const now = '2026-10-22T20:00:00Z';
const fixture = () => Object.assign(emptyTables(), ...seedTables.filter((table) => table.table in emptyTables()).map((table) => ({ [table.table]: structuredClone(table.rows) })));
const catalog = (source = 'live') => publicCatalog(fixture(), source, now);
const labels = { trips: 'Trips', bookingStatus: 'Booking status', footerAbout: 'Trips inside Egypt', destinations: 'Destinations', faq: 'FAQ', offers: 'Offers', blog: 'Blog' };

function view(source = 'live') {
  const c = catalog(source);
  return { c, settings: resolveSettings(c.site_settings) };
}

test('owner SEO fields, localized canonical links and canonical type aliases drive metadata', () => {
  const { c, settings } = view();
  const trip = c.trips[0];
  const seo = resolvePageSeo({ catalog: c, settings, labels, locale: 'en', route: 'trip', slug: trip.slug, configuredUrl: 'https://travel.example' });
  assert.equal(seo.title, trip.seo_title_en);
  assert.equal(seo.description, trip.seo_description_en);
  assert.equal(seo.canonical, `https://travel.example/en/trips/${trip.slug}`);
  assert.deepEqual(seo.languages, {
    ar: `https://travel.example/trips/${trip.slug}`,
    en: `https://travel.example/en/trips/${trip.slug}`,
    'x-default': `https://travel.example/trips/${trip.slug}`,
  });
  assert.equal(seo.noIndex, false);
  assert.equal(canonicalTypePath('day-use'), '/day-use');
  assert.equal(canonicalTypePath('owner-added-type'), '/trip-types/owner-added-type');
  const alias = resolvePageSeo({ catalog: c, settings, labels, locale: 'en', route: 'type', slug: 'day-use', configuredUrl: 'https://travel.example' });
  assert.equal(alias.canonical, 'https://travel.example/en/day-use');
});

test('local, demo, unavailable, missing and booking pages are non-indexable without leaking refs', () => {
  const { c, settings } = view();
  assert.equal(resolvePageSeo({ catalog: c, settings, labels, locale: 'ar', route: 'trips', configuredUrl: 'http://localhost:3000' }).noIndex, true);
  const demo = view('demo');
  assert.equal(resolvePageSeo({ catalog: demo.c, settings: demo.settings, labels, locale: 'ar', route: 'trips', configuredUrl: 'https://travel.example' }).noIndex, true);
  assert.equal(resolvePageSeo({ catalog: c, settings, labels, locale: 'ar', route: 'trip', slug: 'missing', configuredUrl: 'https://travel.example' }).noIndex, true);
  const booking = resolvePageSeo({ catalog: c, settings, labels, locale: 'en', route: 'booking', slug: 'TWA-PRIVATE', configuredUrl: 'https://travel.example' });
  assert.equal(booking.noIndex, true);
  assert.equal(booking.canonical, null);
  assert.equal(booking.languages, null);
  assert.doesNotMatch(JSON.stringify(booking), /TWA-PRIVATE/);
});

test('sitemap emits only canonical bilingual public URLs and honors publication and feature guards', () => {
  const { c, settings } = view();
  const entries = buildSitemapEntries(c, settings, 'https://travel.example');
  const urls = entries.map((entry) => entry.url);
  assert.equal(urls.length, new Set(urls).size);
  assert.ok(urls.includes('https://travel.example/day-use'));
  assert.ok(urls.includes('https://travel.example/en/day-use'));
  assert.ok(!urls.some((url) => url.includes('/trip-types/day-use')));
  assert.ok(!urls.some((url) => /booking|admin|api|TWA-/i.test(url)));
  assert.ok(!urls.some((url) => url.includes('/policies/')));
  settings.values['features.show_blog'] = false;
  settings.values['features.show_offers'] = false;
  const hidden = buildSitemapEntries(c, settings, 'https://travel.example').map((entry) => entry.url);
  assert.ok(!hidden.some((url) => url.includes('/blog')));
  assert.ok(!hidden.some((url) => url.endsWith('/offers') || url.endsWith('/en/offers')));
  assert.deepEqual(buildSitemapEntries(catalog('demo'), resolveSettings(catalog('demo').site_settings), 'https://travel.example'), []);
  assert.deepEqual(buildSitemapEntries(c, settings, 'http://localhost:3000'), []);
});

test('structured data uses displayed price and availability, and ratings only from live public reviews', () => {
  const input = fixture();
  const trip = input.trips[0];
  input.public_reviews.push({ id: 'real-review-1', trip_id: trip.id, name: 'Published reviewer', rating: 4, comment_source_locale: 'en', comment_ar: null, comment_en: 'Published feedback', photos: [] });
  input.public_reviews.push({ id: 'real-review-2', trip_id: trip.id, name: 'Published reviewer', rating: 5, comment_source_locale: 'en', comment_ar: null, comment_en: 'Published feedback', photos: [] });
  const c = publicCatalog(input, 'live', now);
  const settings = resolveSettings(c.site_settings);
  const data = buildStructuredData({ catalog: c, settings, locale: 'en', route: 'trip', slug: trip.slug, configuredUrl: 'https://travel.example' });
  const tripData = data['@graph'].find((item) => item['@type'] === 'TouristTrip');
  const departure = upcoming(c, trip.id)[0];
  assert.equal(tripData.offers.price, displayPrice(c, trip, departure).adult);
  assert.equal(tripData.offers.priceCurrency, 'EGP');
  assert.equal(tripData.offers.availability, 'https://schema.org/InStock');
  assert.deepEqual(tripData.aggregateRating, { '@type': 'AggregateRating', ratingValue: 4.5, ratingCount: 2, bestRating: 5, worstRating: 1 });
  const demo = publicCatalog(input, 'demo', now);
  assert.equal(buildStructuredData({ catalog: demo, settings: resolveSettings(demo.site_settings), locale: 'en', route: 'trip', slug: trip.slug, configuredUrl: 'https://travel.example' }), null);
});

test('FAQ schema rows exactly match visible filtering and JSON-LD escapes script delimiters', () => {
  const { c, settings } = view();
  const query = { category: c.faq_categories[0].slug };
  const visible = visibleFaqs(c, undefined, query, 'en');
  const data = buildStructuredData({ catalog: c, settings, locale: 'en', route: 'faq', query, configuredUrl: 'https://travel.example' });
  const faq = data['@graph'].find((item) => item['@type'] === 'FAQPage');
  assert.deepEqual(faq?.mainEntity.map((item) => item.name), visible.map((row) => row.question_en ?? row.question_ar));
  const escaped = serializeJsonLd({ value: '</script><script>alert(1)</script>\u2028&' });
  assert.doesNotMatch(escaped, /<|>|&|\u2028/);
  assert.match(escaped, /\\u003c\/script\\u003e/);
  const type = c.trip_types[0];
  const typeData = buildStructuredData({ catalog: c, settings, locale: 'en', route: 'type', slug: type.slug, query: { q: 'not-a-visible-filter' }, configuredUrl: 'https://travel.example' });
  const typeFaq = typeData['@graph'].find((item) => item['@type'] === 'FAQPage');
  assert.deepEqual(typeFaq.mainEntity.map((item) => item.name), visibleFaqs(c, type.id, {}, 'en').map((row) => row.question_en ?? row.question_ar));
});

test('OG currency sanitization removes only bidi controls from actual Arabic Intl output', () => {
  const formatted = new Intl.NumberFormat('ar-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(765);
  assert.equal(formatted, '\u200f\u0667\u0666\u0665\u00a0\u062c.\u0645.\u200f');
  assert.equal(sanitizeOgBidiControls(formatted), '\u0667\u0666\u0665\u00a0\u062c.\u0645.');
  assert.equal(sanitizeOgBidiControls(`A\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069 B`), 'A B');
  assert.doesNotMatch(sanitizeOgBidiControls(formatted), /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/u);
});

test('OG image validation permits only explicit image origins and rejects SSRF-shaped URLs', () => {
  assert.ok(allowedOgImageUrl('https://images.unsplash.com/photo-1?auto=format'));
  assert.ok(allowedOgImageUrl('https://project.supabase.co/storage/v1/object/public/public-media/trips/a.webp', 'https://project.supabase.co'));
  for (const value of ['http://images.unsplash.com/photo-1', 'https://evil.example/image.jpg', 'https://127.0.0.1/image.jpg', 'https://project.supabase.co.evil.example/image.jpg', 'https://project.supabase.co/auth/v1/user', 'https://project.supabase.co/storage/v1/object/public/private-media/a.webp', 'file:///etc/passwd', '/brand/icon.png']) {
    assert.equal(allowedOgImageUrl(value, 'https://project.supabase.co'), null, value);
  }
});

test('OG image fetch retries one transport failure but not rejected content', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls += 1;
      if (calls === 1) throw new Error('cold connection');
      return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/png' } });
    };
    assert.equal(await fetchBoundedOgImage('https://images.unsplash.com/photo-1'), 'data:image/png;base64,AQID');
    assert.equal(calls, 2);

    calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return new Response('not an image', { status: 200, headers: { 'content-type': 'text/html' } });
    };
    assert.equal(await fetchBoundedOgImage('https://images.unsplash.com/photo-1'), null);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('analytics is disabled and unqueued by default, requires consent, rejects extra private fields, and gates duplicate success', () => {
  const sent = [];
  const adapter = { send: (event) => sent.push(event) };
  const event = { name: 'view_trip', params: { trip_slug: 'safe-trip', locale: 'en' } };
  disableAnalytics();
  assert.equal(trackAnalytics(event), false);
  configureAnalytics({ enabled: true, consentGranted: false, adapter });
  assert.equal(trackAnalytics(event), false);
  configureAnalytics({ enabled: true, consentGranted: true, adapter });
  assert.equal(trackAnalytics({ name: 'unknown_event', params: { locale: 'en', inquiry_kind: 'group' } }), false);
  assert.equal(trackAnalytics({ name: 'view_trip', params: { trip_slug: 'safe-trip', locale: 'en' }, email: 'private@example.com' }), false);
  assert.equal(trackAnalytics({ name: 'submit_booking', params: { trip_slug: 'safe-trip', locale: 'en', booking_ref: 'TWA-SECRET' } }), false);
  assert.equal(trackAnalytics(event), true);
  const gate = createSuccessEventGate();
  assert.equal(gate('private-success-key', () => trackAnalytics({ name: 'submit_booking', params: { trip_slug: 'safe-trip', locale: 'en' } })), true);
  assert.equal(gate('private-success-key', () => trackAnalytics({ name: 'submit_booking', params: { trip_slug: 'safe-trip', locale: 'en' } })), false);
  assert.equal(sent.length, 2);
  assert.ok(sent.every((item) => Object.keys(item.params).every((key) => !/phone|email|customer_name|ref|token|text|message/i.test(key))));
  disableAnalytics();
});

test('analytics adapters fail soft for synchronous throws and asynchronous rejections', async () => {
  const event = { name: 'view_trip', params: { trip_slug: 'safe-trip', locale: 'en' } };
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    configureAnalytics({ enabled: true, consentGranted: true, adapter: { send: () => { throw new Error('sync adapter failure'); } } });
    assert.equal(trackAnalytics(event), false);
    let calls = 0;
    configureAnalytics({ enabled: true, consentGranted: true, adapter: { send: async () => { calls += 1; throw new Error('async adapter failure'); } } });
    assert.equal(trackAnalytics(event), true);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls, 1);
    assert.deepEqual(unhandled, []);
  } finally {
    process.removeListener('unhandledRejection', onUnhandled);
    disableAnalytics();
  }
});

test('OG uses the verified static Tajawal font, keeps its license, traces runtime assets, and bounds bilingual titles', () => {
  const font = readFileSync(new URL('../public/fonts/Tajawal-Bold.ttf', import.meta.url));
  assert.equal(font.subarray(0, 4).toString('hex'), '00010000');
  assert.equal(createHash('sha256').update(font).digest('hex'), '0342ab6b74b6bd1b4b5bf7beda45a9734a2b3147a31e8a3a45b6a3417a52d9d7');
  assert.match(read('public/fonts/OFL-Tajawal.txt'), /Copyright 2018 Boutros International/);
  assert.match(read('public/fonts/OFL-Tajawal.txt'), /SIL OPEN FONT LICENSE Version 1\.1/);
  const config = read('next.config.ts');
  assert.match(config, /outputFileTracingIncludes/);
  for (const asset of ['Tajawal-Bold.ttf', 'OFL-Tajawal.txt', 'brand/icon.png']) assert.match(config, new RegExp(asset.replace('.', '\\.')));
  const renderer = read('lib/seo/og-image.tsx');
  assert.match(renderer, /lineClamp: 4/);
  assert.match(renderer, /maxHeight: "244px"/);
  assert.match(renderer, /flexDirection: "row-reverse"/);
  assert.match(renderer, /titleLength > 96 \? 34/);
});

test('route plumbing contains no vendor scripts or automatic environment-ID activation', () => {
  const root = read('app/layout.tsx');
  const analytics = read('lib/analytics/events.ts');
  const publicPage = read('components/site/PublicPage.tsx');
  const repository = read('lib/public/repository.ts');
  assert.doesNotMatch(root, /googletagmanager|facebook\.net|gtag\(|fbq\(|<Script/);
  assert.doesNotMatch(analytics, /NEXT_PUBLIC_(?:GA4|META)|document\.createElement|localStorage|cookie/i);
  assert.match(publicPage, /resolvePageSeo/);
  assert.match(publicPage, /serializeJsonLd/);
  for (const field of ['seo_title_ar', 'seo_title_en', 'seo_description_ar', 'seo_description_en', 'og_media_id']) assert.match(repository, new RegExp(field));
});
