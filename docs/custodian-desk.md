# Custodian desk

Migration `0016_custodian_desk.sql` adds front-desk intake, storage, custody history, and collection codes. Custodians can log and manage items under **Workspace → Desk**. Custodians and administrators can add, rename, or retire storage locations. Add an active location before the first intake.

## Intake and custody

Intake saves a normal Found report through the shared report and photo pipeline. The logging custodian owns the report, with `held_by_desk` identifying institutional custody. The optional hander name or role is separate from the report revision. Custodians can read it in the item’s desk history view. Search, matching, and claimant pages omit it.

The held list groups items by storage location and can filter by location or search the public title and summary. A retired location stays on existing items and in history. A new intake or move requires an active location. Append-only custody events record receipt, movement, physical release, disposal, or donation. History preserves the storage name at the time of the event. Completion releases the item automatically and closes the report through the standard handover workflow.

The due list shows items still held at least 90 days after intake with no pending or approved claim. To change the age, update `equista.desk_policy.disposal_days` on the singleton policy row. A different custodian from the one who logged the item must record the disposal or donation and enter a reason. That action closes the open report through the normal report transition and records the outcome in the audit trail. A listing already closed by retention or cancelled by account deletion keeps its terminal state. Physical custody remains visible in Desk until staff record what happened to the item.

The logger can review and handle claims on institutional desk items. Custodians still cannot handle their own claims, claims linked to their own lost reports, or claims on personal Found reports they own. Desk items earn no finder credit.

## Handover codes

Set `HANDOVER_CODE_KEY` as a server-only 32-byte base64url key. Use the same value on every app instance that uses this database. This command generates a value for the secret store.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Set `HANDOVER_PUBLIC_ORIGIN` to the deployment’s HTTPS origin for scannable QR codes. For a same-device local check, an HTTP localhost origin also works. Codes longer than the encoder’s 134-byte capacity, or deployments without a valid origin, show the PIN alone. The QR encoder is local and sends no claim or code data to an external service.

On approval the database issues a six-digit PIN and an opaque QR token, valid for 14 days. The database stores their hashes, a random salt, expiry, and failed-attempt count. The server-only key and salt let the authenticated claimant see the same PIN until expiry or replacement. Keep this key separate from database backups and claim evidence keys. If the key changes, affected codes need regeneration. Claims approved before this migration also need a one-time regeneration.

The claimant shows the code in **My claims**. A signed-in custodian can open the QR to prefill the PIN, or type the six digits in **Record handover**. The QR contains an opaque token and its destination shows the handover form without ownership evidence. Custodians who sign in after scanning must scan again. Incomplete handovers do not need the PIN. Five incorrect attempts lock the code. Custodians can generate a replacement on the standard handover page, which invalidates both previous values and records an audit event. Completion and revocation invalidate the code.

## Isolated verification

```sh
node --test tests/desk-*.test.mjs tests/wave-six-*.test.mjs tests/roles-additive-db.test.mjs tests/community-rewards-db.test.mjs tests/notifications-db.test.mjs tests/retention-*.test.mjs
npx tsc --noEmit
```

The database fixtures use PGlite. Setting `EQUISTA_WAVE6_PG_BIN` additionally enables the Wave 6 race test on a temporary loopback PostgreSQL instance. The test suite does not need Neon credentials.
