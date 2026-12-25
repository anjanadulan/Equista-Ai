# Wave 6 claims, handover, and staff tools

## Setup

Use a development Neon branch for the walkthrough. Apply the migrations with `npm run db:migrate` using the direct connection for that branch. Seed the taxonomy and provision the four verified campus test accounts as described in the [README](../README.md#disposable-test-accounts-optional).

Add `CLAIM_EVIDENCE_KEYS` to the Next.js server environment before enabling claims. Its value is a JSON object keyed by positive integer versions. Each value is a base64url-encoded 32-byte key. Generate a version 1 key for the environment with this command and copy the output to the server secret store.

```sh
node -e "console.log(JSON.stringify({1:require('node:crypto').randomBytes(32).toString('base64url')}))"
```

New claims use the highest configured version. Retain every key version still referenced by claims. When rotating, add a new version and update each instance's keyring before routing claim traffic across those instances. Evidence with a missing or invalid key is unavailable and cannot be approved. Keep the keyring out of client variables and source control.

## Walkthrough

1. As the claimant, open a found item from keyword search and submit fictional ownership evidence. Reload **My claims** and open the claim. Repeat with a separate item from a current AI suggestion. The form preselects your lost report.
2. Open the claim URL as another reporter, as an administrator, and while signed out. Inspect **Review queue** as the custodian. Only the claimant and custodians without a claim of their own on the item should see claim evidence. The review page also shows the finder's private report text.
3. Submit competing claims for the same found item. Exercise pending withdrawal, reasoned rejection, approval, and revocation. Approve one claim and check that the approved reports are locked against ordinary reporter edits. Change a pending claim's report in another session and check that the custodian must reload before approving.
4. Record an incomplete handover with a reason, then complete the return. Verify the found report closes and the approval becomes **Handed over**. Try linked lost reports that are unverified, verified and visible, and verified but hidden when the custodian records the handover. A linked lost report closes only in the verified and visible case.
5. As the custodian, hide and restore an open report. Check its keyword result and AI suggestion in a reporter session. As the administrator, assign a role to a different verified account, then add, rename, and retire categories and zones. Verify existing reports retain their taxonomy references. Open **Audit history** and confirm the actor, timestamp, record, and outcome appear without private evidence or free-text reasons.

## Verification commands

`node --test tests/wave-six*.test.mjs` runs isolated SQL and encryption checks. The SQL tests apply the complete migration chain with pgvector in PGlite. To include the two-session race test, set `EQUISTA_WAVE6_PG_BIN` to a local PostgreSQL executable directory containing `initdb`, `pg_ctl`, and `psql`. That test creates and removes a temporary loopback-only PostgreSQL cluster without needing Neon credentials.

`npm run typecheck` checks TypeScript. The browser walkthrough above is the staging smoke test for real Neon Auth roles and the Next.js forms.
