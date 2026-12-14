# Hosted Turnstile diagnosis

## Status

The hosted failure's immediate cause is proven: a fresh fictional booking produced exactly `turnstile_verification_failed missing_token`, and no Siteverify request occurred. The booking form therefore reached the server without `turnstile_token`; remote secret presence and Access behavior were not the failing path for that attempt.

The source mechanism was reproduced in a real Chrome/React DOM test. The forms rendered `turnstile_token` as a React-controlled hidden input with `value=""`, while the widget callback changed its DOM value imperatively. A normal date/traveller state rerender restored the controlled empty value and removed the solved token before `FormData` submission. The local fix has behavioral coverage but has not been deployed or confirmed by a post-fix hosted booking.

No deployment, booking submission, database write/query, Access change, secret change, test key, or validation bypass was performed during this fix.

## Evidence

- Safe runtime evidence was exactly `turnstile_verification_failed missing_token`; the listener was then stopped. Because missing input fails closed before fetch, no Siteverify call occurred.
- A pre-fix Chrome/React regression test called the real widget callback with `solved-token`, changed the booking date, and failed with `date/traveller form rerender erased the solved token`.
- The widget now owns an uncontrolled hidden `turnstile_token` input through a ref. Neither form supplies a competing controlled value, so date and traveller rerenders preserve the solved value and native `FormData` includes it.
- Explicit rendering sets `response-field: false`, deliberately preventing Cloudflare from adding an implicit `cf-turnstile-response` field; the server contract remains the single existing `turnstile_token` field.
- Cloudflare documents that Turnstile tokens expire after five minutes and are single-use. Expiry/error clears the owned input, and a failed server action clears it and calls `turnstile.reset`: <https://developers.cloudflare.com/turnstile/get-started/server-side-validation/>.
- OpenNext `1.20.15` calls `populateProcessEnv` on the first Worker request and copies string bindings/secrets from the Worker environment into `process.env`. This rules out a general OpenNext runtime env-bridging gap.
- Authenticated Wrangler deployment metadata showed that the current deployment includes a later secret-change deployment. Secret presence does not prove that its value belongs to the public sitekey's widget or is current.
- Wrangler does not expose Turnstile token-validation analytics through its CLI. No OAuth/API credential was extracted and no raw Cloudflare API capture was made. The account owner can inspect the widget's **Turnstile > Analytics > Token validation** dashboard, which reports aggregate valid/invalid Siteverify requests: <https://developers.cloudflare.com/turnstile/turnstile-analytics/token-validation/>.

## Safe runtime diagnostics

A failed verification logs only:

```text
turnstile_verification_failed <reason>
```

Allowed reasons and actions:

| Reason | Meaning / next action |
| --- | --- |
| `missing_configuration` | Runtime secret or public sitekey is absent/empty. Recheck binding names and deployment. |
| `missing_token` | The submitted form did not contain a widget token. Investigate browser/widget lifecycle. |
| `siteverify_invalid_input_secret` | Cloudflare rejected the secret. Re-enter or rotate the secret from the same Turnstile widget that owns the deployed sitekey. |
| `siteverify_invalid_input_response` | Cloudflare rejected the token as invalid, malformed, or expired. Check widget/sitekey ownership and submission timing. |
| `siteverify_timeout_or_duplicate` | The token expired or was already redeemed. The new client reset supplies a fresh token after failure. |
| `siteverify_missing_input_secret`, `siteverify_missing_input_response`, `siteverify_bad_request` | Siteverify considered the request incomplete/malformed; inspect the fixed request construction, not private request data. |
| `siteverify_internal_error`, `siteverify_network_error`, `siteverify_http_error`, `siteverify_invalid_response` | Cloudflare/runtime transport or response failure. Retry once only after checking service status. |
| `siteverify_rejected` | Siteverify returned a failure without a documented allowlisted code. Inspect aggregate dashboard analytics; do not log the raw response. |

The logger never includes the token, secret, IP, headers, submitted form/customer data, raw response, status body, or exception text. Unknown Cloudflare error strings collapse to `siteverify_rejected`.

## Changes

- Extracted an injectable pure verifier with success, missing-input/config, documented Siteverify rejection, HTTP, malformed response, and network classifications.
- Kept server-side validation mandatory in production and all failures closed.
- Trimmed surrounding whitespace from configured secret/token values before validation.
- Kept widget error/expiry clearing, unmount cleanup, and reset after a failed booking or inquiry server action.
- Moved `turnstile_token` into the widget as a ref-owned input with no React `value` or `defaultValue`, and disabled the implicit Cloudflare response field.
- Added a real headless-Chrome/React DOM regression covering date/traveller rerenders, submitted `FormData`, expiry/error clearing, failed-action clear/reset, and unmount cleanup. Chrome is discovered from `CHROME_PATH` or standard install paths; the test reports a skip where Chrome is unavailable.

## Verification commands

Run from the root project:

```powershell
node --test tests/turnstile-verification.test.mjs
npm run typecheck
npm run lint
npm test
npm run build
```

Run the guarded Cloudflare build from the isolated stage only:

```powershell
npm --prefix E:\ZadLoop\TravelWithAbdalla-secret-free-stage run build:cloudflare
```

Never deploy or reuse root `.cloudflare-build` or `.wrangler` artifacts.

## One post-review diagnostic attempt

After the parent reviews these changes and intentionally deploys a fresh guarded E: build, start a temporary tail from the E: stage:

```powershell
node_modules\.bin\wrangler.cmd tail --config wrangler.jsonc --format pretty
```

Then ask the Access-authenticated user for exactly one fresh booking attempt within five minutes. Capture only the allowlisted `turnstile_verification_failed <reason>` line, stop the tail, and apply the matching action above. Do not claim a hosted fix until that attempt succeeds and a booking is independently confirmed through the normal owner workflow.
