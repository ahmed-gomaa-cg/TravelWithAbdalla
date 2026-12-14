import { mkdir, writeFile } from 'node:fs/promises';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:3315');
const tripSlug = process.argv[3] ?? 'fayoum-wadi-el-rayan-day-use';
const artifactDir = process.argv[4];
if (artifactDir) await mkdir(artifactDir, { recursive: true });

async function get(path) {
  const response = await fetch(new URL(path, base), { redirect: 'manual' });
  return { response, body: await response.text() };
}

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function pngDimensions(bytes) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  requireValue(bytes.length >= 24 && signature.every((value, index) => bytes[index] === value), 'response does not have a PNG signature');
  requireValue(String.fromCharCode(...bytes.slice(12, 16)) === 'IHDR', 'PNG is missing its IHDR header');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

async function verifyOg(path, label, artifactName) {
  const response = await fetch(new URL(path, base));
  requireValue(response.ok, `${label} returned ${response.status}`);
  requireValue(response.headers.get('content-type')?.startsWith('image/png'), `${label} did not return image/png`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  requireValue(bytes.byteLength > 1_000, `${label} is unexpectedly small`);
  const dimensions = pngDimensions(bytes);
  requireValue(dimensions.width === 1200 && dimensions.height === 630, `${label} dimensions are ${dimensions.width}x${dimensions.height}, expected 1200x630`);
  if (artifactDir) await writeFile(`${artifactDir}/${artifactName}`, bytes);
  return bytes.byteLength;
}

const robots = await get('/robots.txt');
requireValue(robots.response.ok, `robots.txt returned ${robots.response.status}`);
requireValue(/Disallow:\s*\//i.test(robots.body), 'local/demo robots.txt must disallow crawling');

const sitemap = await get('/sitemap.xml');
requireValue(sitemap.response.ok, `sitemap.xml returned ${sitemap.response.status}`);
requireValue(!/\/booking|\/admin|\/api\/og|TWA-/i.test(sitemap.body), 'sitemap contains a private or non-canonical path');

const trip = await get(`/en/trips/${encodeURIComponent(tripSlug)}`);
requireValue(trip.response.ok, `trip page returned ${trip.response.status}`);
requireValue(/<meta\s+name="robots"\s+content="noindex, nofollow"/i.test(trip.body), 'local/demo trip page must be noindex');
requireValue(/hreflang="ar"/i.test(trip.body) && /hreflang="en"/i.test(trip.body) && /hreflang="x-default"/i.test(trip.body), 'trip page is missing bilingual hreflang links');
requireValue(!/googletagmanager|facebook\.net|gtag\(|fbq\(/i.test(trip.body), 'external analytics code is present');

const booking = await get('/booking?ref=TWA-PRIVATE&token=private-token');
requireValue(booking.response.ok, `booking page returned ${booking.response.status}`);
requireValue(/<meta\s+name="robots"\s+content="noindex, nofollow"/i.test(booking.body), 'booking page must be noindex');
const head = booking.body.split('</head>', 1)[0];
requireValue(!/TWA-PRIVATE|private-token/.test(head), 'booking metadata leaked a private query value');

const sizes = {};
for (const locale of ['ar', 'en']) {
  sizes[`trip-${locale}`] = await verifyOg(`/api/og/trips/${encodeURIComponent(tripSlug)}/${locale}`, `trip OG (${locale})`, `trip-${locale}.png`);
  sizes[`generic-${locale}`] = await verifyOg(`/api/og/${locale}`, `generic OG (${locale})`, `generic-${locale}.png`);
}

console.log(`SEO smoke passed at ${base.href} (${Object.entries(sizes).map(([name, size]) => `${name}: ${size} bytes`).join(', ')})`);
