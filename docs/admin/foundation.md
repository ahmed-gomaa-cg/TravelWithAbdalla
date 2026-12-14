# Admin foundation — module-worker contract

Step 4 supplies the shared infrastructure and implemented operational modules for local review. Work stops before Step 5 (SEO/analytics); DEMO checks do not replace live Supabase verification. Admin is Arabic-only at `/admin`; the public `/en` locale and public routing remain independent. Admin routes render the shared Arabic root document with `lang="ar"`, `dir="rtl"`, and `noindex` metadata.

## File ownership

- A module worker owns only its corresponding `messages/admin/<module>.json` and its assigned module screen/action files. Do not edit another module's translation file.
- `components/admin/ui/` is the shared component kit. Extend its typed props rather than making one-off shared variants.
- `lib/admin/auth.ts`, `source.ts`, `action.ts`, `nav.ts`, `demo-mode.ts`, and `demo/fixtures.ts` are shared contracts; coordinate before changing them.
- SQL migrations and RPC ownership stay with the database worker. Export helpers are completed separately; do not alter `lib/admin/export/**`.

## Data source contract

Server components obtain data through `getAdminSource()`:

```ts
const source = await getAdminSource();
if (source.mode === "demo") {
  const rows = demoRows<Booking>(source, "bookings");
} else {
  const { data, error } = await liveQuery(source, "bookings")
    .select("id,ref_code,status,total,created_at");
  if (error) throw error;
}
```

Live reads use the authenticated cookie-session Supabase client and RLS; `source.user` is the authenticated Supabase user. Never use the service-role client in admin reads. Treat an empty live result as empty; never merge seed data into a configured live source. Demo tables combine `supabase/seed/demo-data.mjs` with typed fictional operational fixtures in `lib/admin/demo/fixtures.ts`. Extend the typed fixture records when a screen needs more preview fields; use fictional customer data only.

DEMO is available only when **no Supabase configuration value is set** and `VERCEL_ENV !== "production"`. The role preview cookie is signed, `httpOnly`, scoped to `/admin`, and expires after 12 hours. Configure `ADMIN_DEMO_SECRET` for repeatable shared local sessions; otherwise a random per-process key is used in development. Every write must be routed through the read-only guard and return the shared `demoReadOnly` message. Do not create alternate demo write paths.

## Server Action contract

Use `adminAction` for mutations. Validate untrusted input with Zod, select the minimum required role, return its discriminated result, and list only affected paths:

```ts
const updateTrip = adminAction({
  schema: z.object({ id: z.string().uuid(), title_ar: z.string().min(1) }),
  role: "staff",
  paths: ["/admin/trips"],
  publicPaths: ["/trips"],
  handler: async (input) => {
    const { id, ...values } = input;
    const db = await createAdminSessionClient();
    const { data, error } = await db.from("trips").update(values).eq("id", id).select().single();
    if (error) throw error;
    return data;
  },
});
```

`adminAction` checks the server-side role, validates schema, blocks demo writes, maps SQL machine codes to Arabic UI messages, and revalidates `/admin` plus the declared affected paths. Never trust client-side role or identifiers. Owner-only pages must call `requireOwner()` on the server; hiding a link is not authorization. **Use `docs/admin/sql.md` RPCs for status/payments/seats/departures; never update those columns directly.** All booking/payment changes must follow the database audit contract.

## Shared UI kit API

Import from `components/admin/ui`:

- Structure: `AdminShell`, `PageHeader`.
- Lists: `DataTable` (table on wider screens, cards on mobile), `FilterBar` (GET form), `Pagination`, `EmptyState`, `StatusBadge`.
- Fields: `Text`, `Textarea`, `NumberField`, `Money`, `DateField`, `TimeField`, `Select`, `Toggle`, `Checkbox`, `BilingualField`, `ListEditor`.
- Actions/feedback: `ConfirmButton`, `FormFeedback`, `TranslationMissingBadge`, `ImageUploader`.

Pass visible text from `Admin.<module>` messages; the shared shell labels are in `Admin.shell`, common labels in `Admin.common`. Keep controls at least 44px, mobile-first, RTL, and use logical CSS properties only. `BilingualField` requires caller-provided Arabic/English labels and missing-translation text; its English input sets `dir="ltr"` and `lang="en"`.

`ImageUploader` accepts files by picker or drop, supports reorder/cover/Arabic and English alt metadata, and sends them through a server action using the user session to `public-media`. The shared browser preparation helper accepts non-empty JPEG/PNG/WebP/AVIF originals up to 25 MiB, honors EXIF orientation, caps the longest edge at 2400 px without upscaling, strips metadata through canvas re-encoding, and targets at most 900 KiB for safe Server Action multipart overhead. It tries WebP quality reduction followed by bounded dimension reductions; when WebP encoding is unavailable it uses JPEG with a white transparency background. Failure to reach the target is localized and no oversized request is sent. The server still independently validates MIME, magic bytes, the 8 MiB ceiling, role, and prefix; do not raise the global Server Action limit.

Staff may upload only below `trips/`; owners may use any safe caller prefix. Demo upload attempts do not write. The optional async `onUploaded(result)` callback receives `{ path, url, alt_ar, alt_en, cover, order }` for each successful item, with zero-based order in the current list. Labels include the preparing, invalid-file, preparation-failed, action-failed, and uploaded states; `labels.altAr`/`labels.altEn` optionally distinguish the bilingual inputs. `ImageItem.alt` remains the Arabic alt for compatibility. Persist the callback result using the assigned module action; uploading alone does not create module records. A later upload click re-emits edited metadata for previously uploaded items without uploading the same file again. Partial successes have already invoked the callback; failed/DEMO uploads do not invoke it for that item. Do not expose service-role credentials.

Public element defaults live in `@layer base` in `app/globals.css`, below Tailwind utilities. Keep new generic element rules in that layer: unlayered defaults can override admin button colors and heading sizes. The `.sr-only` base reset clears the independent logical minimum block size; shared checkbox/switch controls explicitly clear input minimum height/padding while their labels retain 44px targets.

## Messages and routes

Add module strings only to `messages/admin/<module>.json`. `i18n/request.ts` merges these files under `Admin.<module>` for admin requests; public `ar.json`/`en.json` remain unchanged and admin copy is intentionally absent from English. Keep translation-key tests enabled. Navigation entries in `lib/admin/nav.ts` define href, icon, and minimum role. Staff sections are dashboard, bookings, manifest, trips, departures, and reviews. Catalog, offers, inquiries, content, reports, settings/templates, and users require the owner role. Operational route screens are implemented; the catch-all placeholder is not a substitute for a module's server-side guard.

## Build and browser review

Set a separate output directory before build so concurrent `next dev`/build processes do not share `.next`:

```powershell
$env:NEXT_DIST_DIR = ".next-admin-review"
npm run build
npm run verify:admin -- --dist .next-admin-review
```

Next.js automatically adds isolated output type paths (for example `.next-admin-review/types/**/*.ts` and `.next-admin-review/dev/types/**/*.ts`) to `tsconfig.json` during builds. These are temporary build side effects: remove them before handing off changes. Keep only the default `.next/types/**/*.ts` and `.next/dev/types/**/*.ts` entries alongside the source includes. An isolated build may also rewrite the generated `next-env.d.ts` import; finish with a default `.next` build when other workers are done. Remove only confirmed inactive `.next-*` build output directories, after printing and checking each resolved absolute path is a direct child of the workspace and its name starts with `.next-`; never delete `.next` or another worker's active output.

The built-in Node/CDP harness uses the installed Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe`, no Playwright, a temporary browser profile, a free local port, and no stdio pipes. It starts its own `next start` with Supabase variables blank and preview DEMO enabled, then stops only its own child processes. `--only foundation` selects one check module; `--dist` selects a prebuilt output. Browser modules under `tests/browser/admin/*.cjs` export `{name, run(ctx)}`. `ctx` provides `goto`, `evaluate`, `wait`, `check`, `screenshot`, `viewport`, `loginDemo(role)`, `clearCookies`, and `consoleErrors`. Screenshots are written to `%TEMP%\travel-admin-review\`.
