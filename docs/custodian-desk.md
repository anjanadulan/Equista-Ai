# Custodian desk

Migration `0007_custody.sql` adds front-desk intake, storage, custody history, and collection codes. Custodians can log and manage items under **Workspace → Desk**. Custodians and administrators can add, rename, or retire storage locations. Add an active location before the first intake.

## Intake and custody

Intake saves a normal Found report through the shared report and photo pipeline. The logging custodian owns the report, and `equista.is_desk_report` identifies institutional custody. The optional hander name or role is separate from the report revision. Custodians can read it in the item’s desk history view. Search, matching, and claimant pages omit it.

### Items that a student reported online

Migration `0016_custody_and_reminders.sql` adds **Received at the desk** for a found report that already exists. A custodian finds it on the handover page of an approved claim and, for any other open found item, at the bottom of its page in search. They choose a storage place. The item then appears under Desk with a receipt event and an audit entry. Pressing it twice changes nothing. If a colleague already received the item in another place, nothing changes either: a message says so and the page reloads with the place where it is kept. Use a move to change the place.

- **Who:** any custodian except the person who found the item or has a pending or approved claim on it.
- **Before it arrives:** an approval asks the finder to bring the item and tells the owner to wait. The owner's PIN stays available, folded away.
- **When it arrives:** the owner of an approved claim gets one message and sees the storage place. If the item was at the desk before the approval, the owner can collect it at once.
- **Without this step:** staff who have the item and the owner in front of them can open the PIN form below it and hand the item over directly. No custody history is written then.
- **Ownership of the report:** it stays with the finder, who still earns the points and may not decide claims on it. The finder cannot close it while staff hold the item. `equista.is_desk_report` is true only for items that staff logged themselves, and for items whose finder deleted their account.
- **When the finder deletes their account:** an item that the desk holds stays listed and can still be claimed. The report keeps its owner, now shown as `Deleted user`. It is not handed to a custodian, because report owners never change and a new owner could read, edit and export the finder's private text. From then on it counts as the desk's own item, so nobody earns points for its return. Any custodian without a conflict can decide claims on it, as before. Waiting claims go on. The photo is deleted, so staff compare claims with the item itself. The hidden questions stay until the report closes. The same applies to items logged by a custodian who deletes their account.

The app does not know the opening hours or the address of a desk. Put them in the name of the storage place if people need them.

The held list groups items by storage location and can filter by location or search the public title and summary. A retired location stays on existing items and in history. A new intake or move requires an active location. Append-only custody events record receipt, movement, physical release, disposal, or donation. History preserves the storage name at the time of the event. Completion releases the item automatically and closes the report through the standard handover workflow.

The due list shows items still held at least 90 days after intake with no pending or approved claim. To change the age, update `desk_disposal_days` in the single row of `equista.settings`. A different custodian from the one who logged or received the item must record the disposal or donation and enter a reason. That action closes the open report through the normal report transition and records the outcome in the audit trail. Automatic closing and its reminders skip items at the desk, so the disposal age alone decides how long they stay listed. A listing that an older version closed or cancelled while the item was here keeps that state. Physical custody remains visible in Desk until staff record what happened to the item.

The logger can review and handle claims on institutional desk items. Custodians still cannot handle their own claims, claims linked to their own lost reports, or claims on personal Found reports they own. While a custodian has a pending or approved claim on an item, they cannot decide any claim on it, so they cannot reject everyone else and keep it. Another custodian has to. Desk items earn no finder credit.

## Handover codes

Set `HANDOVER_CODE_KEY` as a server-only 32-byte base64url key. Use the same value on every app instance that uses this database. This command generates a value for the secret store.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Set `HANDOVER_PUBLIC_ORIGIN` to the deployment’s HTTPS origin for scannable QR codes. For a same-device local check, an HTTP localhost origin also works. Codes longer than the encoder’s 134-byte capacity, or deployments without a valid origin, show the PIN alone. The QR encoder is local and sends no claim or code data to an external service.

Clear claims on low-value items are [approved at once by fixed rules](ownership-proof.md#8-instant-approval). For these the handover page shows the answers, and staff tick a box to say that they fit the item. Only a custodian who may read the answers can complete such a handover. If someone else has a waiting claim, the handover is refused until a custodian confirms the approval or takes it back.

On approval the database issues a six-digit PIN and an opaque QR token, valid for 14 days. The database stores their hashes, a random salt, expiry, and failed-attempt count. The server-only key and salt let the authenticated claimant see the same PIN until expiry or replacement. Keep this key separate from database backups and claim evidence keys. If the key changes, affected codes need regeneration. Claims approved before this migration also need a one-time regeneration.

The claimant shows the code in **My claims**. A signed-in custodian can open the QR to prefill the PIN, or type the six digits in **Record handover**. The QR contains an opaque token and its destination shows the handover form without ownership evidence. Custodians who sign in after scanning must scan again. Incomplete handovers do not need the PIN. Five incorrect attempts lock the code. Custodians can generate a replacement on the standard handover page, which invalidates both previous values and records an audit event. Completion and revocation invalidate the code.

## Check listings

Rules read the public text of every listing, so custodians only look at the ones that are not clear. These are fixed rules and word lists in `lib/language`, not a trained model. Migration `0018_listing_checks.sql` stores the results.

| What the rules find | What happens |
| --- | --- |
| A phone number, NIC, student number, email address, bank card number or link | The form refuses to save, names the part and says to use the private box. Nothing typed is lost. |
| A clear insult, threat, sexual word or advert | The report is saved but hidden. The author is told that staff will look, and can also change the words. |
| Something unclear: a mild insult, a possible name of a person, a social media account, a number that may be a serial number, words such as "per month" or "20 percent off" | The listing stays visible and staff are asked to look. |

**Where they run.** On the server, for lost and found reports, photo-only reports, edits, desk intake and finds through a QR tag. New tag labels are checked too, because a label becomes the title of a listing. The public title and description are the only texts read. The result is written in the same statement as the report, so a hidden listing is never visible first and is not matched.

**Workspace → Check listings** opens on **Needs a look**: hidden listings first, each with a reason. **It is fine** shows the listing, and the same words in that report are not flagged again. **Hide it** hides it, and the author gets the usual message. The app refuses a decision when the text has changed or a colleague has decided since the page was opened. Custodians cannot decide about their own reports. The other tabs work as before.

**A person decides instead of the app** when the item has an approved claim, is held at the desk, or was reported through a tag, because its owner was just sent to that listing. Those listings are flagged and stay visible.

**When the author edits a listing that only the app had hidden,** the new text is checked and shows again at once if it is clear. A listing that a custodian hid stays hidden until a custodian restores it.

**Records.** `equista.listing_checks` holds the outcome, the reasons, the rules version and the decision for each revision. The audit trail gets the same facts under "System". Neither repeats the words that were found. Matched people are not told about an automatic hide.

**Older listings** are checked by the daily retention job, 25 at a time, oldest first. A checked revision is skipped, also after the rules change. A listing that a custodian restored earlier stays visible as long as its words are the same.

**Second opinion.** With `OPENAI_API_KEY` set, the public title and description of a listing that our rules passed also go to OpenAI's moderation model after the report is saved. It can only ask staff to look. It never hides anything, and nothing changes when it fails or takes longer than three seconds. It has only been tested with invented answers, never with the real service.

### How good the rules are

`node evaluation/listing-checks/measure.mjs` repeats these numbers. All texts were invented by the same author as the rules, in English, Sinhala, Tamil and romanised spelling. They are not real campus listings.

| Example set | Innocent listings stopped | Bad listings caught |
| --- | --- | --- |
| Open while the rules were written, with examples from a review | 6 of 143, 1 of them hidden | 89 of 89 |
| First unseen set, with the first rules | 0 of 60 | **29 of 63** |
| Second unseen set, with the second rules | 1 of 40 | **22 of 43** |
| Third unseen set, with the third rules | 2 of 44, none hidden | **37 of 44** |

A second review then found honest texts that were stopped, such as rent money in an envelope or the initials K.Y.S. The current rules (the fourth) fix those and give the same numbers on all four sets. They have not been measured on a new unseen set.

Only the bold numbers say something about new texts. In the third set the rules caught 15 of 16 personal details and 22 of 28 insults, threats, sexual texts and adverts. Do not read this as "the rules catch 37 of 44": the third set repeats many everyday phrases that the rules know, and the current rules still catch only 22 of the 43 in the second set. **Expect them to miss somewhere between one in six and one in two bad listings.** So an empty **Needs a look** does not prove that every listing is fine. Look through **All open** from time to time.

In these sets, an honest listing was hidden only when it had the words of an offer, such as "order now", together with a price. Other honest listings can still be hidden by mistake, so look at the hidden ones too. The one hidden example is a leaflet that says "order now". No honest listing in an unseen set was hidden, but these sets are small.

No native speaker has checked the Sinhala and Tamil words. They are in the [review sheet](translation-review.md#3-rude-words-and-adverts). After any change to a rule, raise `LISTING_RULES_VERSION` and write a new unseen set before you quote a number.

## Isolated verification

```sh
node --test tests/desk-*.test.mjs tests/listing-*.test.mjs tests/wave-six-*.test.mjs tests/roles-additive-db.test.mjs tests/community-rewards-db.test.mjs tests/notifications-db.test.mjs tests/retention-*.test.mjs
npx tsc --noEmit
```

The database fixtures use PGlite. Setting `EQUISTA_WAVE6_PG_BIN` additionally enables the Wave 6 race test on a temporary loopback PostgreSQL instance. The test suite does not need Neon credentials.
