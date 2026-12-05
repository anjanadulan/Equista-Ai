# Equista AI: Community, rewards, and shadcn plan

**Recommendation:** Make Equista the campus place to get belongings back and thank people who help. The rewards should follow a verified return, not turn lost-and-found into a contest to log the most items.

## What exists today

Equista already has campus accounts, role checks, reports, search, a matching inbox, claims, and staff handover. `components.json` already selects shadcn's `base-vega` style and `app/globals.css` theme tokens; `components/ui` currently contains the shared Button. Report, claim, and staff forms still contain native selects or browser confirmation dialogs. The Rewards route was originally a sample-data preview; it now lives at `app/workspace/(workspace)/(reporter)/rewards/page.tsx` and reads the real reward ledger (migration 0009). Keep the current product theme; do not start over.

Keep the existing Wave 7 evaluation and Wave 8 staging checks running alongside this work. A real campus pilot still needs institutional approval.

## 1. Make the existing app feel finished

- [ ] Add only the shadcn primitives the product needs: Field, Input, Textarea, Select/Combobox, Alert Dialog, Sheet, Badge, Tabs, Skeleton, and Empty. Use the current colors, radii, typography, and Phosphor icons. Use [Base UI Select](https://ui.shadcn.com/docs/components/base/select) for short lists, Combobox for long lists, and [Alert Dialog](https://ui.shadcn.com/docs/components/base/alert-dialog) where an action is hard to undo.
- [ ] Replace `window.confirm` for closing reports, rejecting claims, and staff actions. Make the action and consequence explicit and return focus to its trigger. Give file inputs a styled accessible label and preview, but keep the actual picker and existing private upload controls.
- [ ] Give reporting, search, inbox, claim, and staff review consistent pending, validation, success, empty, and error states. Keep a phone-friendly filter sheet; allow keyboard navigation without a mouse. Preserve form names, server validation, and role gates.
- [ ] Verify the two-reporter + custodian + administrator flow on phone and desktop, with keyboard only, slow network, rejected uploads, and the wrong account. Collect before/after screenshots for the final report.

## 2. Turn the Rewards preview into a real feature

**First release:** a private “My impact” page, a few badges, and an opt-in monthly leaderboard. Start with recognition, not money.

| Event | Suggested pilot policy |
| --- | --- |
| A found item is returned through a staff-confirmed handover | 10 points to the verified finder, once per returned item |
| A report or claim is filed, a photo is added, or AI suggests a match | 0 points |
| First verified return, then five verified returns | First Return and Campus Helper badges |
| A return is disputed, reversed, or fraudulent | Hide disputed credit while it is reviewed; record a compensating entry if reversed |

- [ ] Add a small server-owned points ledger, not an editable points counter. Each award stores the verified handover, recipient, event type, points, policy version, and time. Enforce a unique award per handover and policy action. Insert the award in the existing database transaction that finalizes the handover; if that is impractical, write a durable event in that transaction and let an idempotent job award it. Replayed and simultaneous requests must not pay twice. Do not award self-claims or unverified returns; a custodian must not approve their own reward.
- [ ] Add a server-side rewards module and scoped reads. Extend `db/migrations/` in a new migration, keep claim evidence out of reward reads, and replace the `RewardsScreen` fixture with actual balance, badge progress, and a useful first-return empty state. Keep the detailed history visible only to its owner and authorized reviewers.
- [ ] Release a campus-only board showing display alias, badge, and monthly points. Participation is off by default; use a generated or chosen moderated alias, never an email. No item descriptions, photos, claim evidence, locations, or activity times. Hide the board below a minimum participation threshold, let people opt out immediately, and show shared ranks for ties. Do not rank by value of belongings.
- [ ] Test duplicate handovers, concurrent awards, self-dealing, wrong-role reads, opt-out, disputed awards, month boundaries, and ledger reversal. Put the feature behind a campus flag and use synthetic data for the demo.
- [ ] Add sponsor vouchers only after the campus approves the policy, funding, and abuse controls. If approved, use a small catalog with stock, a private single-use code, an expiry, and staff redemption. No cash, peer-to-peer transfers, or rewards based on personal item value.

## 3. Make it feel like a community

**Ship first:**

1. **Campus return goal.** “18 of 30 items returned this month,” with no personal details. It gives everyone something to work toward, even if they never join the leaderboard.
2. **Private thank-you.** After a verified return, let an owner send a preset thank-you through the inbox. Nothing public, no contact information, and no messaging during an open claim.
3. **Watchlists.** Let users opt in to in-app alerts for categories or zones they choose. Combine repeated alerts, expose quiet hours, and never show private reports.

**Pilot next:** verified staffed drop-off points with location and hours; a printable QR code pointing to a public reporting page, never a private claim; a moderated “returns this month” activity panel with aggregate milestones; and approved club challenges scored by completed returns. Only expand community surfaces once there is enough participation to protect small groups.

**Defer:** open DMs, a public feed of claims, cross-campus rankings, cash rewards, and streaks that encourage spam. Keep human review authoritative. AI can suggest likely matches, but cannot approve a claim or award points.

## Release order and proof

| Phase | Ready when |
| --- | --- |
| UI upgrade | Existing report-to-handover flows pass on phone and desktop; keyboard and focus are verified. |
| Private points and badges | One verified handover earns one award; replays, races, and reversals are covered. |
| Community launch | Leaderboard opt-out and small-group privacy work; campus goal and thank-yous work with seeded accounts. |
| Optional vouchers | Campus approval, inventory, fraud review, and single redemption are demonstrated. |

For the final report, capture one complete seeded walkthrough and track report-to-return completion, median time to return, false suggestions, duplicate rewards prevented, and abuse reports. Treat popularity and AI matching quality separately: keep the held-out keyword/text/image/combined comparison in the evaluation workstream. Publish measured results even if the new ranking or incentives don’t improve outcomes.
