# Admin invite acceptance, set-password and forgot-password

Invited staff and people recovering a password can use Supabase's **default** Invite and Reset Password templates. Custom SMTP and template editing are optional, not prerequisites. The app keeps using `@supabase/ssr` cookie sessions; no service-role key is used to accept a link or create its session.

## Supported flows

### Default Supabase templates

```
Owner invite / "نسيت كلمة المرور؟"
        │ redirectTo: <site>/admin/auth/callback?next=/admin/set-password
        ▼
Supabase's ConfirmationURL verifies the e-mail token
        │
        ├─ implicit: callback#access_token=…&refresh_token=…&type=invite|recovery&sb=
        └─ PKCE:     callback?code=…&sb_flow_id=…  (recovery started in this browser)
        ▼
GET /admin/auth/callback returns a minimal inline-only document
        │ removes query/fragment immediately; implicit asks the recipient to re-enter the e-mail, then POSTs once
        ▼
POST /admin/auth/callback validates with Supabase Auth and checks an ACTIVE owner/staff profile
        │ session cookies are committed only after both checks pass
        ▼
/admin/set-password → updateUser({ password }) → /admin or /admin/no-access
```

The default mail's exact HTML is controlled by Supabase. The supported contract is that its confirmation link uses Supabase's `ConfirmationURL`, which returns to the supplied `redirectTo`. No claim is made here about the HTML currently shown by any particular Dashboard preview.

Supabase Auth's upstream [`AccessTokenResponse.AsRedirectURL`](https://raw.githubusercontent.com/supabase/auth/master/internal/tokens/service.go) currently adds one empty `sb` parameter to successful implicit fragments as a Supabase identifier. Upstream [`verifyGet`](https://raw.githubusercontent.com/supabase/auth/master/internal/api/verify.go) passes successful implicit invite/recovery responses through that redirect builder before its `303`. This upstream branch is not proof of the exact Auth version deployed in TEST, but the same standard fragment shape reproduced the local parser failure in real Chrome. The application allowlist omitted `sb`, so it rejected the whole valid fragment before showing the recipient form. The fix treats only one empty fragment `sb` as inert metadata: it is never POSTed or used as authentication authority. An absent marker remains accepted; duplicate, nonempty, query-string, unknown, mixed, and unsupported-type inputs still fail closed.

Protected TEST evidence distinguishes three events: the first provider verification succeeded and redirected, the application then rejected the callback fragment before the e-mail form, and a repeated click reached provider verification again only after the one-time link had already been consumed. The later provider expiry error therefore does not show that the first click expired before use, and provider verification success does not establish successful application invite acceptance.

### Existing custom `token_hash` templates

The old server-only path remains supported without change:

```
/admin/auth/confirm?token_hash=…&type=invite|recovery|email&next=/admin/set-password
        ▼
verifyOtp({ type, token_hash }) on the cookie-session anon client
        ▼ (303)
/admin/set-password (or /admin for type=email)
```

This path is useful if custom SMTP/template editing is available, but it is no longer required.

## Routes and security properties

| Route | Behaviour |
| --- | --- |
| `GET /admin/auth/callback` | Performs no Auth exchange. Returns a resource-free HTML document with an inline nonce script, `default-src 'none'`, `connect-src 'self'`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, no analytics, and no external resource. The script copies credentials into memory and immediately removes the full query/fragment with `history.replaceState`. For implicit links it accepts an absent marker or one empty fragment `sb`, discards that inert marker, and asks the recipient to re-enter the address that received the message; PKCE remains automatic because its verifier is browser-bound. It then sends one JSON POST and never uses `localStorage` or `sessionStorage`. |
| `POST /admin/auth/callback` | Requires the short-lived HttpOnly callback-context cookie, exact same `Origin`, JSON content type, and (when present) `Sec-Fetch-Site: same-origin`. It rejects missing, partial, duplicated, mixed, unknown, or oversized parameters. The browser never includes `sb` in this POST. Only `invite` and `recovery` implicit types are accepted. PKCE must exchange successfully with its cookie-backed verifier and report `redirectType=recovery`. All tokens/codes are validated by Supabase Auth; no client claim is trusted. |
| `GET /admin/auth/confirm` | Existing custom-template path. Accepts `token_hash`, `type` (`invite`, `recovery`, or `email`) and optional `next`; verifies with `verifyOtp`, then answers 303. |
| `/admin/set-password` | Requires an authenticated session. DEMO shows a preview-only note. The form enforces a matching password of at least 10 characters and calls `updateUser` through the user's own session. |
| `/admin/login` | Existing sign-in and neutral forgot-password form, plus generic `error=link|preview|disabled` banners. |

For the default callback, the server first calls `getUser()` to refuse replacement of an already authenticated browser session. After `setSession` or `exchangeCodeForSession`, it calls `getUser()` again. An implicit callback must also match the re-entered recipient address case-insensitively; this prevents a different admin from silently planting their own valid session in a signed-out browser. The server then applies the same role/profile conditions as the panel: `current_app_role()` must be `owner` or `staff`, the `profiles` row must be active, and its role must match. Cookie mutations are staged in memory and are attached to the response only after this gate succeeds. A normal anon key is the only key used.

All failures use only `/admin/login?error=link` (or `error=preview` in DEMO). Tokens, codes and SDK errors are never put into the DOM, response JSON, redirects, logs, storage, or analytics. The re-entered e-mail exists only in its input and the one same-origin POST; it is never reflected back, persisted, logged, or sent to analytics.

### Existing signed-in session

Do not open an invitation while another admin account is signed in in that browser: the callback deliberately refuses account replacement. Sign out first or, preferably, open the invitation in a separate private browser window. Do this **before the first click** because the upstream e-mail verification token can be single-use. If it was already consumed, request a new invitation/reset link.

### Cloudflare Access

The protected TEST site is behind Cloudflare Access. The intended recipient must finish Cloudflare Access authentication **before opening the Supabase e-mail link**, then open the link without an intervening Access redirect. A URL fragment is browser-only and is not sent to servers; an authentication redirect before the callback document runs can lose it. The callback itself removes the fragment before any other resource or navigation.

### PKCE browser binding

Password recovery started from `/admin/login` stores the PKCE verifier in HttpOnly-compatible Supabase cookies and appends a flow identifier where supported by the installed SDK. Open that recovery e-mail in the same browser/session that requested it. A missing, wrong, expired or already-consumed verifier/code fails generically. Default invitation links normally use the implicit form because the recipient's browser did not initiate the owner's server-side invite.

## Safe `next`

`safeAdminNext()` accepts only `/admin` or `/admin/...`, keeps a safe query, and drops fragments. It rejects absolute/protocol-relative URLs, backslashes, controls, encoded separators/NUL, escaping dot segments, look-alike paths, and values over 512 characters. The fallback is `/admin/set-password` (`/admin` only for the existing custom `type=email` path).

## Forgot password

- Calls `resetPasswordForEmail(email, { redirectTo: <site>/admin/auth/callback?next=/admin/set-password })`.
- A well-formed address always gets the same Arabic response whether the account exists, Auth rejects, configuration is missing, or the browser is throttled.
- The short browser cookie throttle remains 60 seconds and is not a security boundary; Supabase's own limits remain authoritative.
- DEMO sends nothing.

## Invitations

`inviteStaffUser` passes the same callback `redirectTo` to `inviteUserByEmail`. The owner's session still creates the active `profiles` row; the callback will not commit a session unless that profile exists, is active, and has a matching `owner`/`staff` role. The elevated client remains confined to sending the invitation and admin user lookup/cleanup; it is never used by the callback.

## Supabase Dashboard setup

### URL configuration — Authentication → URL Configuration

- **Site URL:** the deployed origin, with no trailing slash. It must match `NEXT_PUBLIC_SITE_URL`.
- **Redirect URLs:** allow the admin paths for each environment, for example:
  - `http://localhost:3000/admin/**`
  - `https://YOUR-DOMAIN/admin/**`

The generated default-flow destination is `…/admin/auth/callback?next=/admin/set-password`; `/admin/**` covers it. The existing custom destination is under `/admin/auth/confirm` and is covered too.

### E-mail templates

No template edit is required. Keep the default Supabase Invite and Reset Password templates if custom editing is unavailable. If custom SMTP/templates are enabled later, either keep `ConfirmationURL` (recommended for both callback forms) or use the documented `token_hash` confirm URL explicitly.

Do not enable public signup, anonymous sign-in, magic-link login, or social providers for the admin area. Keep e-mail/password enabled, public signups disabled, and the Dashboard minimum password length at 10 to match the form. Database profile/RLS checks remain defence in depth.

### SMTP and delivery

This implementation does not change SMTP or mail delivery and does not read or expose SMTP credentials. Protected TEST uses owner-managed custom SMTP, and the observed message reached provider verification; that evidence establishes delivery for that attempt, not successful application acceptance. The currently hosted template content was not inspected here.

## First owner

Create the Auth user/profile using the existing bootstrap procedure in the README/SQL, then open the invite or recovery link in a signed-out/private browser after Cloudflare Access is already authenticated. The callback requires the active owner profile before accepting the session.

## Environment

No new variable or dependency is required. `NEXT_PUBLIC_SITE_URL` builds redirect URLs; `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` configure both the normal cookie client and the staged callback client. The global public browser client remains unchanged with `persistSession=false`, `autoRefreshToken=false`, and `detectSessionInUrl=false`.

## Verification

- `node --test tests/admin-auth-flow.test.mjs` covers the existing `token_hash` path, implicit invite/recovery with and without one empty fragment `sb`, rejection of duplicate/nonempty/query `sb`, unknown, mixed, code/error and unsupported-type inputs, PKCE success and verifier/expiry failure, DEMO, signed-in replacement refusal, active profile/role gates, cookie staging, same-origin checks, safe navigation, no elevated callback client, the final callback-specific `Referrer-Policy: no-referrer` and `X-Frame-Options: DENY` overrides after global headers, the admin locale-routing bypass, and a real Chrome regression proving URL cleanup before e-mail entry, marker omission from the POST, generic error payloads, and no browser-storage persistence.
- The former browser test consumed source produced by TypeScript-to-CommonJS transpilation, so it did not exercise Cloudflare/esbuild's rewrite of the route bundle. That blind spot allowed `Function#toString()` to serialize injected `__name` helper calls which did not exist in the callback page. The callback now emits literal standalone JavaScript source and never serializes an already bundled executable function.
- After building the secret-free stage, run `node scripts/verify-admin-auth-callback.mjs --stage E:\ZadLoop\TravelWithAbdalla-secret-free-stage`. It starts that stage's local Worker on `127.0.0.1:8788`, fetches the actual generated callback HTML, verifies nonce-only CSP/no-referrer/DENY/no-store/noindex and the absence of bundled closure helpers, then executes the actual inline script in Chrome. CDP intercepts the same-origin callback POST and final admin navigation before either reaches the Worker, blocks external browser requests, and uses fake credentials only. Its invite and recovery fixtures use the upstream-faithful successful implicit fragment including `expires_at` and one empty `sb`; it proves URL scrubbing before e-mail entry, marker omission from the POST, generic invalid handling, and PKCE safe navigation. It does not test hosted Supabase Auth.
- Project-wide `typecheck`, `lint`, test and build commands cover integration. The generated-bundle browser gate is intentionally separate from generic `npm test` because it requires a completed Cloudflare build and Chrome.
- After explicit owner approval, the parent published the reviewed secret-free E build as protected TEST Worker version `77664073-43a3-4b25-a023-c9b8edff7d33`. Parent checks passed: focused auth 26/26, full tests 387/387, typecheck, lint, Next and Cloudflare builds, the original `sb=` Chrome reproducer, and the actual generated-Worker Chrome gate (35 assertions, exit 0 after owned-process cleanup). All four changed files matched the stage, and 2183 bundle files contained zero exact matches for the private service key. Anonymous main/login/callback and version-preview callback requests returned 302 to Cloudflare Access after publication; the three encrypted runtime secrets remained present.
- Still not verified after this fix: a hosted direct invitation completing through recipient confirmation, session validation, the active role/profile gate and password setup. An owner-run protected TEST check is still needed; already-consumed one-time invitation links must not be retried. No mail, invitations, reset requests, password changes, user/profile mutations, or remote SMTP/Auth configuration changes were performed during this implementation/publication. Existing owner/staff recovery, login and role/access checks were owner-reported hosted results, not parent-observed live Auth verification.
