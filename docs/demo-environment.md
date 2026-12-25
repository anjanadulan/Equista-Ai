# Local demo

`npm run demo` starts the real app at http://localhost:3100 with fictional people and items. It never connects to the live system. Use it to rehearse a presentation and to take screenshots.

All people, items, photos and events in the demo are invented.

## Start and stop

1. Stop any other `next dev` in this folder. Both would use `.next/dev`, and Next.js allows only one.
2. Run `npm run demo` and wait for "Equista demo is ready". The first start takes longer because Next.js compiles the pages.
3. Open http://localhost:3100/workspace/sign-in.
4. Press Ctrl+C to stop. Everything is kept in memory, so a restart is also a reset.

You need Node.js 24 and `npm install`. You do not need `.env.local`, a database or any key.

## Accounts

The password for every account is `equista-demo-2026`.

| Email | Person | Role | `--as` name |
| --- | --- | --- | --- |
| owner@student.nibm.lk | Nethmi Perera | Reporter | `owner` |
| finder@student.nibm.lk | Kasun Silva | Reporter | `finder` |
| impostor@student.nibm.lk | Sahan Fernando | Reporter | `impostor` |
| custodian@nibm.lk | Ishara Gunawardena | Custodian | `custodian` |
| assistant@nibm.lk | Ruwan Bandara | Custodian | `assistant` |
| admin@nibm.lk | Dilani Jayasuriya | Administrator | `admin` |

You can also register a new campus address. The verification code is printed in the terminal.

## What is in it

There are 19 reports from the last two weeks, with photos, matches, notifications and a campus map, and two desk items from about three months ago. Two of the reports wait under **Check listings**: a lunch bag with a rude word, which stays visible, and an advert that the rules hid.

| Item | State |
| --- | --- |
| Blue water bottle | Lost and found reports match. Nobody has claimed it, so use it for a live claim. |
| Yellow folding umbrella | At the desk, no claim. Use it to show an instant approval: as `owner`, answer Lanka Rain, Green and 3. |
| Calculator | The impostor was rejected. The owner's claim is waiting for a decision. |
| Wallet | The impostor's claim is waiting for a decision. |
| Backpack | The owner's claim is approved, but the item is not at the desk yet. The owner waits, and the PIN is folded away. |
| Umbrella | Returned, with a thank-you message. |
| Charger, earbuds | Matched, no claim. The earbuds were found with a photo only. |
| Keys, glasses, notebook | No match. |
| Blue umbrella | At the desk for more than 90 days, so it is in "Held too long". The assistant took it in, so the custodian may give it away. |
| Grey cap | Given away. It is in the list of items that left the desk. |

Nine found items have hidden details. For the bottle these are the letters under the base (NP), the colour of the band inside the lid (orange) and the number of dents near the bottom (2). The other answers are in `scripts/demo/ownership.mjs`.

The seed calls the same SQL functions as the app. Each step runs now, and then its timestamps are moved to the day in the story.

Ids stay the same after a restart: `demoId("bottle-found")` or `demoId("claim-wallet")` from `scripts/demo/shot.mjs`.

The item photos are saved in `.demo/photos`, so you can upload them. Try `bottle-search.webp` in photo search.

## What is real and what is simulated

| Part | In the demo |
| --- | --- |
| Pages, server actions, matching worker code | Real, unchanged |
| Database | PGlite in memory, with every file of `db/migrations` |
| Sign-in | A local server for the Neon Auth calls the app makes |
| Private photos | A local store in memory |
| Jina embeddings | **Simulated.** Word concepts are hashed into a vector. A photo gets a vector close to the text of its item. |
| Email | Not sent. The subject is printed in the terminal. |

Match scores in the demo only show how the app works. Do not quote them as accuracy results.

A photo that is not one of the demo photos gets a vector from its own bytes, so it matches nothing in particular.

## Photo suggestions with a real key

The photo check for faces and numbers works without a key, because it runs in the browser. The suggestions from OpenAI are off, and the finder gets question ideas from fixed rules instead.

To show the real suggestions, set your own key before the start:

```
EQUISTA_DEMO_OPENAI_API_KEY=sk-... npm run demo
```

In PowerShell: `$env:EQUISTA_DEMO_OPENAI_API_KEY = "sk-..."; npm run demo`. The terminal then says "Photo suggestions: on". Photos that a finder agrees to send, and the text of listings for the [listing check](custodian-desk.md#check-listings), go to the real OpenAI and cost money. `OPENAI_API_KEY` in your shell or in `.env.local` is never used for this.

## Network guard

The guard runs inside every Node.js process of the demo (`scripts/demo/network-guard.mjs`).

- Calls to the database, sign-in, photo, Jina and email hosts go to local servers.
- Every other address outside this computer is refused with `EQUISTA_DEMO_REFUSED`, and the terminal shows `[demo guard] refused host:port`. Seeing `registry.npmjs.org` there is normal: Next.js looks for updates.
- The database and sign-in names end in `.invalid`, which cannot exist on the internet. If the guard were missing, the app would fail instead of reaching the live system.
- Every variable in the `.env` files is replaced with an empty or throwaway value before Next.js starts.

There are two exceptions. With `EQUISTA_DEMO_OPENAI_API_KEY`, the guard also lets connections to `api.openai.com` on port 443 through. And Next.js downloads the page fonts with code that does not run in Node.js. A local proxy allows this for `fonts.googleapis.com` and `fonts.gstatic.com` only. Without internet the app uses a fallback font.

The guard does not cover your own browser. The browser used by the screenshot tool can reach only `localhost`.

## Screenshots

Start the demo first. Then, in a second terminal:

```
npm run demo:shot -- --as owner --out shots /workspace/dashboard /workspace/reports
```

Options: `--width 390`, `--dark`, `--locale si` or `ta`. Leave out `--as` for public pages. The tool saves one full-page PNG per path and prints console errors and failed requests. It expects Chrome in `C:/Program Files/Google/Chrome/Application`; set `EQUISTA_CHROMIUM` for another place.

## Rehearsal of the whole story

```
npm run demo:rehearsal
```

Start the demo first. This plays the story in Chrome with four people, each in their own session, and checks every step:

1. The finder reports a pencil case with a photo and three secret questions.
2. The impostor posts a vague lost report and is matched. The photo they get must be small and grey, and no answer may be on the page.
3. The impostor guesses. The owner finds the item with a Singlish search and answers in Singlish.
4. The custodian must see no evidence for the impostor and strong evidence for the owner. The custodian approves the owner.
5. The finder is asked to bring the item, and the owner is told to wait. After the custodian receives it, the owner must see a PIN and the clear photo. A wrong PIN must be refused. The right PIN completes the handover.
6. The owner's claim is finished, the impostor's claim is not approved, the report is closed and the item is no longer listed.

The first wrong state stops the run with exit code 1, the text of the page and `failed.png`. The screenshots are in `.demo/rehearsal`, or in the folder after `-- --out`. Every run deletes that folder first.

- Each run makes its own items, named "Purple pencil case R12345", and does not touch the seeded ones. If it fails, it tries to take its reports and claims back.
- The app allows 5 claims and 10 reports per person per hour, so you can run it about 5 times an hour. A restart of the demo resets this.
- It reads button texts from `lib/i18n/messages/en.json`, so new wording does not break it. A changed flow does.
- Matching uses the simulated AI here. The rehearsal shows that the steps work together, not that real matching finds the item.

## Your own script

```js
import { demoId, openBrowser } from "./scripts/demo/shot.mjs"

const browser = await openBrowser()
try {
  const custodian = await browser.session({ as: "custodian" })
  const page = await custodian.page()
  await page.goto("/workspace/review/" + demoId("claim-wallet"))
  await page.type("textarea[name=reason]", "The details do not match.")
  await page.click("text=Reject claim") // opens the question
  await page.click("text=Reject claim") // confirms it
  await page.waitForText("Rejected")
  await page.screenshot("rejected.png")
  console.log(page.problems)
} finally {
  await browser.close()
}
```

- `browser.session({ as, width, height, dark, locale })` has its own cookies, so several people can be signed in at once.
- A page has `goto`, `click`, `type`, `press`, `upload`, `waitForText`, `until`, `settle`, `run`, `screenshot` and `close`. `problems` lists errors since the last `goto`.
- A target is a CSS selector, `text=Label`, or `option=Label` for an open list.
- Open pages ignore the automatic reload of Next.js, so an edit does not empty a form. They load new code on the next `goto`.
- While a dialog is open, only the dialog is searched. The header has its own search form, so start form selectors with `main`.

## When a migration fails

The start stops and names the file. To work without the newest migrations, set the last number to apply:

```
EQUISTA_DEMO_MAX_MIGRATION=0013 npm run demo
```

The pages may need the newer migrations, so use this only to test the demo itself.

## Tests

```
node --test tests/demo-network-guard.test.mjs tests/demo-services.test.mjs
```

The first file checks that a request to a `neon.tech` address never opens a connection or a name lookup. The second runs the real Neon, Blob and embedding clients against the local servers and checks the seeded story.
