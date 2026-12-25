# Installable app and web push

EquistaAI installs as a standalone app from `/workspace`. Its manifest is `app/manifest.ts`, its icons live in `public/icons/`, and `app/layout.tsx` sets the theme colour and Apple touch icon. Icons are generated from `public/icons/equista-mark.svg` with `node scripts/generate-pwa-icons.mjs`.

## Service worker and caching

`public/sw.js` is registered by `components/pwa/register-sw.tsx`. It runs in production builds. To test it under `next dev`, set `NEXT_PUBLIC_PWA_DEV=true` and use HTTPS.

| Request | Strategy |
| --- | --- |
| `/workspace`, `/api`, `/account`, `/t` (and sub-paths) | Network only. Never stored. A failed navigation shows `/offline`. |
| `/_next/static/*`, `/icons/*` | Cache first. Hashed build output and icons, identical for every user. |
| `/offline` | Precached. Friendly message only, with no account data. |
| Any other same-origin navigation | Network, falling back to `/offline`. HTML is not stored. |

The cache name is versioned (`equista-static-v1`). Activation deletes older `equista-*` caches. Cross-origin requests and non-GET requests are not intercepted.

## Web push

Push notifications use the same inbox notifications as the workspace bell. Each notification is one push at most, per subscribed browser.

### Environment

| Variable | Purpose |
| --- | --- |
| `VAPID_PUBLIC_KEY` | Public key returned by `GET /api/push/public-key` and used by the browser to subscribe. |
| `VAPID_PRIVATE_KEY` | Signs the VAPID authorization. Server only. |
| `VAPID_SUBJECT` | Contact URI for push services, starting with `mailto:` or `https://`. |

Generate a key pair once with `npx web-push generate-vapid-keys`, then copy the two keys into the server environment. Both keys must come from the same run. The private key is URL-safe base64 of the 32-byte scalar (43 characters), which is the format the library expects. If any of the three variables is missing or invalid, push is disabled: the subscribe route returns 503, the account toggle is hidden, and the cron worker does nothing.

### Library

Encryption (RFC 8291, `aes128gcm`) and VAPID signing (RFC 8292) use the `web-push` library, pinned to exactly `3.6.7` in `package.json`, with `@types/web-push` `3.6.4` for types. `lib/push/web-push.ts` builds each request with `webpush.generateRequestDetails` and sends it through an injected `fetch`, using `redirect: "error"` and a 10-second timeout. Upgrade the library only with the push tests passing.

### Routes

- `POST /api/push/subscribe` saves the browser's subscription for the signed-in profile. It requires a same-origin JSON request and an HTTPS endpoint on a known push service. Each profile keeps at most ten endpoints.
- `POST /api/push/unsubscribe` removes one endpoint owned by the signed-in profile.
- `GET /api/push/public-key` returns the public VAPID key. It is not secret.

The account page has an "App notifications" switch. Permission is requested only when someone turns it on. The page never requests permission on load.

### Delivery

`GET /api/cron/notifications` (the same scheduled call used for email) also sends pending pushes. Push runs independently of email, so a push failure never changes the email result. It leases 20 deliveries at a time until none are waiting ([schedule](deployment.md#scheduled-jobs)). A push for a notification older than three days is never sent, so a daily run that starts late or is skipped once loses nothing (migration `0016`).

- **Payload:** only the notification title and the inbox path (`/workspace/inbox`). No body text, evidence, names, addresses or report details reach the push service.
- **Scope:** a subscription receives only notifications created after it was saved. A new device does not receive old notifications.
- **Idempotency:** `equista.notification_deliveries` has one row per notification and subscription. Delivered rows are never sent again.
- **Leases:** a lease lasts two minutes. A stale lease cannot mark a delivery.
- **Backoff:** transient failures (network errors, 408, 425, 429 and 5xx) retry with exponential backoff, for up to eight attempts within three days of the notification.
- **Gone:** 404 and 410 responses delete the subscription.
- **Permanent failures:** other 4xx responses stop retrying that delivery.
- **Account deletion:** soft-deleting a profile deletes its push endpoints.

Push endpoints are fetched by this server, so the subscribe route accepts only HTTPS URLs on known push services (`fcm.googleapis.com`, `push.services.mozilla.com`, `notify.windows.com`, `push.apple.com`). Add a host there when a new browser needs one.

## Database

Migration `0009_notifications.sql` adds `equista.push_subscriptions` and `equista.notification_deliveries`, along with the functions used above. `0016_custody_and_reminders.sql` replaces the lease function. Each function checks the actor. Subscription writes go through `equista.save_push_subscription` and `equista.delete_push_subscription`.

## Tests

- `tests/push-db.test.mjs`: scoping, the endpoint limit, idempotency, leases, backoff, 410 removal, soft-delete cleanup and payload contents. Runs on PGlite.
- `tests/push-web-push.test.mjs`: captures the request from `sendWebPush` and checks it independently. The body is decrypted with the subscriber's private key using node:crypto, the VAPID JWT is verified as ES256 against the public key (aud, exp, sub), and the TTL, Urgency and Content-Encoding headers are checked. Also covers provider status mapping and input validation.
- `tests/push-sw.test.mjs`: static checks on `public/sw.js`, plus a run of the worker in a sandbox that confirms private paths never touch a cache and notification clicks stay on this origin.
