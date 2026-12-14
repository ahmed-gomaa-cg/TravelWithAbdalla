# Settings, message templates and users

All three screens are owner-only (`requireOwner()` on every page and, through `adminAction({ role: "owner" })`, on every write). In DEMO they render real seed/fictional data and every write returns the shared read-only message.

## Settings — `/admin/settings`

- Generated from `lib/content/settings-registry.json`, grouped as branding, contact, social, booking, payment, notifications, features, SEO, UI copy (and `system.*`). `announcement.*` is left to the content module. Labels and help are the registry's Arabic text.
- Field by type: text (`tel`/`email`/`url` by format), `localized_text` (`BilingualField`), number (with min/max and "default / allowed range" under it), boolean (`Toggle`), media (select from `media_assets`).
- `lib/admin/settings/model.ts` is the one validation (`validateSave` = `validatorFor` + "a localized setting that ships with an Arabic default keeps its Arabic part"); the form runs it live, the server action runs it again. UI-copy overrides stay plain text because the registry validator enforces it.
- **Default vs saved:** a value is "saved" only when it differs from the registry default; a missing or invalid row resolves to the default (what the public site does). "Reset to default" deletes the `site_settings` row.
- **Value columns:** `settingColumns` writes exactly one `value_*` column for the type and nulls the rest (`site_settings_value_matches_type`); saving upserts a seed-shaped row so a deleted row can be recreated. A test compares it with the seed.
- Saving or resetting calls `revalidatePath("/", "layout")` (every public page, both locales) plus `/`, `/en`, `/admin/settings`.

## Message templates — `/admin/settings/templates`

- Lists the seeded WhatsApp/email rows; Arabic and English tabs; the English body is optional (falls back to Arabic).
- Placeholder chips and validation come from `templatePlaceholders[key]` / `validateMessageTemplate` in code, never from the row's `placeholders` column. Chips insert `{name}` at the caret.
- Preview uses fictional sample values from `messages/admin/settings.json` (`samplesAr` / `samplesEn`) through `renderTemplate`; a test proves every seeded body renders completely.
- Owners edit body and the active toggle only; keys cannot be created. A row with a key unknown to the code is shown read-only.

## Users — `/admin/users`

- Lists `profiles` through the owner session (RLS). E-mails are not stored in `profiles`; they are read server-side per profile id with Auth Admin.
- Invite by e-mail (staff or owner) → `inviteUserByEmail`, then the `profiles` row is inserted with the **owner's own session**. If the insert fails, the auth user created seconds earlier is deleted so the invite can be retried; an older user is never deleted.
- Change role, deactivate/reactivate. The DB trigger error "last active owner" (SQLSTATE `23514`) becomes a clear Arabic message; a user cannot deactivate themselves (checked server-side, button disabled in the UI).
- No password field or password handling anywhere in the app.

### Service-role boundary

`lib/admin/users/invite.server.ts` (`import "server-only"`) is the only file that creates the elevated client (`createServiceRoleClient`): `inviteStaffUser` and `getUserEmails`. Both call `requireOwner()` first and refuse non-live or non-owner identities before any elevated client exists. It is on the allowlists in `tests/architecture.test.mjs`. Everything else uses the cookie session.

Setup for invitations (documented in `.env.example`): `SUPABASE_SERVICE_ROLE_KEY` on the server, and `NEXT_PUBLIC_SITE_URL + /admin/login` in the project's Auth redirect URLs. The invited person sets their own password through the e-mail flow; the app has no set-password page yet (see the final report).

## Tests

`node --test tests/admin-settings.test.mjs tests/admin-users.test.mjs tests/architecture.test.mjs`, and `npm run verify:admin -- --dist <dist> --only settings,users` for the browser checks (DEMO owner, staff → no-access, 360/1440px, 44px targets, read-only writes, no console errors). No migration was needed.
