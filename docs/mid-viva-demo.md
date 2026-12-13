# Equista AI: mid-viva demo

## Preflight

- Use a staging or isolated demo environment with verified finder, claimant and custodian accounts. Do not publish the samples below on the production branch. Prefix each sample title with [VIVA DEMO] and keep real student details out.
- Before the viva, sign into each role in a separate browser profile, verify the three accounts share the same demo environment, and rehearse one entire return. Treat rewards and photo matching as optional until enabled and tested there.
- Keep one completed synthetic case and screenshots from your own rehearsal as a backup. Explain which steps are recorded if the live run stalls.

## Sample items

Use the closest campus zones available in the demo dropdown. Set the found time after the lost time.

| Report | Title | Category | Suggested zone | Public summary | Private evidence |
| --- | --- | --- | --- | --- | --- |
| Found | [VIVA DEMO] Blue insulated bottle | Bottles | Library | Blue metal bottle with a black lid, found near the study tables. | Small star sticker under the base. |
| Lost | [VIVA DEMO] Blue water bottle | Bottles | Library | Left a navy insulated bottle near the library study tables earlier today. | Small star sticker under the base. |
| Found | [VIVA DEMO] Black folding umbrella | Umbrellas | Campus entrance | Compact black umbrella left by the entrance. | Yellow thread around the wrist loop. |
| Found | [VIVA DEMO] Gray calculator | Electronics | Computer lab | Gray scientific calculator found beside a lab workstation. | Initials QA written inside the slide cover. |

## Five-minute live flow

1. **0:00–0:30, Dashboard.** “Equista is a campus lost-and-found app that helps students find likely matches without publishing everything needed to prove ownership.”
2. **0:30–1:30, Finder.** Publish the found bottle in the demo environment. Show which information appears publicly and which is private. Preload the umbrella and calculator as distractors.
3. **1:30–2:30, Claimant.** Create the matching lost report and search for “blue bottle.” Show the library or category filter. If AI suggestions are ready, explain why the pair surfaced; if not, use keyword search and explain that suggestions are asynchronous. Start a claim with the private sticker clue.
4. **2:30–4:00, Custodian.** Open the review queue, verify the clue, approve the claim, and record the handover. Show the resulting state on the claimant side. Do not describe a report as closed unless the UI actually confirms it.
5. **4:00–5:00, Explain results.** End with privacy and verified handovers. Show rewards only if enabled in the demo environment and verified after handover. The current port-3000 workspace shows rewards disabled. For evaluation numbers, use `docs/wave-7-evaluation-results.md` and label the comparison as a small synthetic offline test, not live accuracy.

## Brave smoke test (port 3000)

- Confirmed signed-in Dashboard and report form; lost/found choices and public/private fields were present.
- Submitted a keyword search for “blue bottle”; saw the query persist and the empty-results state render.
- Confirmed Claims and Inbox empty states, the My tags registration screen, and the Rewards disabled message.
- Not tested: a published report, positive search results, photo matching, tag persistence, and the cross-role claim/handover. Port 3000 is configured for production Neon, so no demo records were published there.


## Published demo listings

The following two fictional, photo-free Found reports were published through the approved localhost UI and verified in Explore. Their descriptions clearly say that no real items are being held. The earlier blue-bottle story is an alternative, not seeded data.

- [Casio fx-991EX](http://localhost:3000/workspace/search/74aee91f-4bc0-4357-a6be-7a3ea58f6b2e) — Computing Labs.
- [Sony WH-CH520](http://localhost:3000/workspace/search/7f49f8ce-2372-4bbd-9713-e6146db8d54b) — Library.

For the live viva, open Explore, choose Found, and show both listings. Then search for Casio and use its report as the claim walkthrough example. A real claim and handover still need separate claimant and custodian sessions; they were not performed as part of publication.

## Full rehearsal checklist

| Step | What to show | Verification |
| --- | --- | --- |
| Sign-in and dashboard | Open the signed-in workspace; show the report and recent items cards. | Verified in Brave on port 3000. |
| Report and search | Open Explore, choose Found, and search for Casio. Show the campus listing, then open the owner view to compare what is private. | Both samples published; Casio query returned only Casio; campus listing did not show the private clue. |
| Matching | Open Possible matches on an item. Show a ranked suggestion only after you have a matching lost report from a separate test account and the worker has finished. | Existing Casio panel shows processing, no suggestion. Matching logic passed isolated tests. |
| Claim and handover | A second verified reporter submits the clue. An independent custodian reviews, approves, and confirms the return. Show the resulting state, not just the confirmation dialog. | Claim, review and handover logic passed isolated tests. Live rehearsal needs the two test sessions. |
| Tags and inbox | Show how a QR tag can lead a finder to the report form. Show the resulting notification without revealing the private note. | Screens opened in Brave; tag scan, privacy and inbox delivery passed isolated tests. No live scan/notification was performed. |
| Rewards and leaderboard | Show the rewards-disabled state on this instance. In an approved rewards-enabled environment, confirm a verified return earns points only once, then show opt-in visibility. | Disabled in Brave; verified-return and leaderboard privacy passed isolated tests. |
| Admin and privacy | Explain role separation, audit history and aggregate analytics. | Admin permission and analytics privacy checks passed in isolated tests. |

Test run: 159 passed, 3 skipped, 0 failed. The skipped checks need standalone PostgreSQL or a disposable hosted database. The browser fixture used Brave; these results do not establish live provider or multi-account sign-off.

## Rewards: Owlet to First Return and back

On an isolated demo instance, open Rewards as a fresh opted-in finder (Owlet). Complete a fictional item’s verified handover to unlock First Return. Have a separate reviewer dispute and reverse the credit; refresh to show the badge is no longer earned. Follow the [role-by-role rewards walkthrough and expected results](./rewards-viva-walkthrough.md).
