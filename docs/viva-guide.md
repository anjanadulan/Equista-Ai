# Viva guide

Everything here runs on `npm run demo`: your own computer, invented people, simulated AI. Nothing touches the live system.

## 1. Open with the impostor

Say this first, before any slide:

> Someone finds a wallet and posts a photo. I want that wallet. I write "I lost a brown wallet". The app matches us and shows me the finder's photo. Now I describe the photo, and that is my proof. The app itself taught me the answer.
>
> Equista closes that gap. A matched person sees only a grey blur. The finder writes secret questions. When someone answers, we check whether the app had already shown that answer. If it had, the answer earns nothing.

One sentence for the project: **"Equista does not only ask whether the answer is right. It asks how the person could know it."**

## 2. The day before

1. Run `npm run demo` and wait for "Equista demo is ready".
2. In a second terminal, run `npm run demo:rehearsal`. It plays the whole story in Chrome and stops at the first thing that is wrong. The screenshots are in `.demo/rehearsal`. Copy them to a USB stick. They are your backup.
3. Stop the demo with Ctrl+C and start it again. That also resets the data.
4. Practise the script below with a clock.

Five minutes before: start the demo, then open **four browser profiles** (or Chrome, Chrome incognito, Edge and Edge InPrivate) at http://localhost:3100/workspace/sign-in. One sign-in each. Open each page of the script once, because the first visit is slow.

| Window | Email | Person |
| --- | --- | --- |
| 1 | finder@student.nibm.lk | Kasun, found a blue bottle |
| 2 | impostor@student.nibm.lk | Sahan, wants a bottle |
| 3 | owner@student.nibm.lk | Nethmi, lost the bottle |
| 4 | custodian@nibm.lk | Ishara, works at the desk |

The password is always `equista-demo-2026`.

## 3. Five-minute script

| Time | Window | Click | Say |
| --- | --- | --- | --- |
| 0:00 | none | none | The opening above. |
| 0:40 | 1 Kasun | **My reports**, "Blue metal water bottle". Under "Secret questions", press **Show answers**. | "The finder wrote three questions. The answers are not in the photo or the text. They are encrypted, and no AI company gets them." |
| 1:10 | 2 Sahan | **Browse items**, "Blue metal water bottle", **This is mine, start a claim**. Answer: letters `KS`, colour **Black**, dents **I'm not sure**. Skip the extra details. **Send my claim**. | "He can read the listing like everyone. There is no photo here. So he has to guess." |
| 2:00 | 3 Nethmi | On **Home**, open "1 possible match to check" for the blue bottle, then **Compare both items**. | "This is a real match, and still she sees only a blur. The clear photo is not hidden by the page. The server never sends it." |
| 2:30 | 3 Nethmi | **This looks like mine, start a claim**. Answer: letters `NP`, "Another colour" `thambili`, dents `2`. **Send my claim**. | "Thambili is orange, in Sinhala with English letters. Students write like this." |
| 3:15 | 4 Ishara | **Claims to check**, Sahan's claim on the bottle. Then open Nethmi's claim from the list of other claims on the same page. | "Not enough evidence here. Strong evidence there. Each answer says why, and the summary says it in two lines. Two people want this bottle, so the app decides nothing. She does." |
| 4:00 | 4 Ishara | **Your answers match the item.**, **Approve claim**, confirm. **Hand over the item**. | "Her reason goes to the claimant, so the page warns her not to reveal which answer was right." |
| 4:20 | 3 Nethmi | Reload the claim. Read the PIN out loud. | "Only now does she see the clear photo, and a PIN that works once." |
| 4:35 | 4 Ishara | Type the PIN, **Confirm and hand over**, confirm. | "The item is closed, and Sahan's claim is closed with it." |
| 4:50 | none | none | "What we do not solve: a friend who knows the item as well as the owner. That is why a person checks everyone at the desk." |

If you have one minute more, show one of these:

- **A claim without waiting.** As Nethmi, open **Browse items**, "Yellow folding umbrella", and start a claim. Answer `Lanka Rain`, **Green** and `3`. She has the PIN at once. Say: "Nobody else claimed it, it is a cheap item, and every answer proves something. These are fixed rules, not AI. They can only say yes. Ishara still compares the answers with the umbrella before she gives it away." It works once per start of the demo.
- Sinhala or Tamil in the language menu, or `.demo/photos/bottle-search.webp` in the photo search.

Do not say "95% accurate", "secure" or "first in the world". Say what was measured.

## 4. The numbers, and what they do not show

### Matching, version 3 ([full results](evaluation-v3.md))

240 lost reports against 96 found items, all invented, on groups not used for tuning:

| | Before (v2) | Now (v3) |
| --- | --- | --- |
| Right item among the five shown | 70 of 192 (36.5%) | **180 of 192 (93.8%)** |
| Sinhala | 0 of 37 | 32 of 37 |
| Tamil | 0 of 39 | 34 of 39 |
| Suggested something when nothing was right | **2 of 48 (4.2%)** | 12 of 48 (25%) |

Say the bad number yourself, before they find it: **v3 suggests wrong items more often than v2.** Without the invented dates it is 33.3%. We chose this because a missed item never goes home, and a wrong suggestion costs one look.

"Strong match" was right in 128 of 142 cases (90.1%). The target was 95%, so we missed it.

They do **not** show:

- how it works for real students. An AI model wrote every text, and no native speaker has checked them;
- anything about photos. There were none in the test;
- Sinhala or Tamil listings. All found items were in English.

### Ownership checks ([simulation](ownership-proof.md#7-simulation))

2,000 invented people per row, three questions per item:

| Who | Strong evidence, clear photo | Strong evidence, blurred photo | Answers good enough for an instant approval |
| --- | --- | --- | --- |
| Impostor who was matched | 35.5% | **0.7%** | 0.1% |
| Impostor who lists six guesses per question | 0.0% | 0.0% | 0.0% |
| Impostor who hides four guesses in one sentence | 0.0% | 0.0% | 0.0% |
| Impostor who prepared two likely marks per answer | 4.8% | 4.8% | 0.0% |
| Impostor who gives the most common answer each time | 1.6% | 1.6% | 1.4% |
| Someone who held the item briefly | 14.7% | 14.7% | 7.1% |
| Owner | 86.3% | 86.3% | 73.5% |
| Owner who forgets a lot | 46.6% | 46.6% | 25.2% |

They do **not** show how often real people cheat, or how good finders are at writing questions. The simulation assumes that 60% of the answers could be read from a clear photo. Another assumption gives another number. The [user study](user-study-kit.md) is there to replace these assumptions.

## 5. Questions they will probably ask

**There are already lost-and-found apps with AI. What is different here?**
The matching is not the new part. Text and photo matching exist. Our point is what happens after the match. A match shows a stranger the evidence they need, so we track what each claimant could have seen and give no credit for it. We have not found this combination in the projects we know, but we have not done a full literature check. See section 6.

**Can the AI be wrong?**
Yes, and we measured it: 12 right items missed out of 192, and wrong suggestions for 12 of 48 reports. So AI never approves a claim, and it takes no part in checking the answers. Those are compared by fixed rules on our own server. The same rules approve clear claims on low-value items at once. A custodian decides the rest and checks everyone at the desk.

**You approve claims without a person. Is that not dangerous?**
It would be for a phone, so valuable items are excluded. It only works for categories that an administrator allows, on a first try, with three answers that all prove something, when nobody else ever claimed the item, when it has no QR tag of another person, and twice a month per person. It can only approve, never reject. If the real owner claims later, the handover stops until a custodian has chosen. And the item is still at the desk, where staff compare the answers with it. In the simulation about one in twelve people who had held the item briefly would pass the answer rule, and about one in sixty strangers who always give the most common answer. So we do not call it safe on its own.

**What if the finder writes a bad question?**
The form refuses a question when the answer is already in the listing, and it refuses phone numbers and emails. It offers ready questions about things a photo does not show. It cannot stop an easy question. Yes/no, choice, colour and number questions are worth fewer points than free text, because they are easier to guess. Yes/no, left/right, big/small, and a choice with fewer than four options never count as proof on their own. The app cannot tell when another free-text question is easy, so the custodian sees the question next to the answer. Without questions, the custodian compares free text with the item.

**What if someone writes a long list of guesses?**
Every thing an answer names counts as one guess, also inside a sentence. Two things share the points, and they are never enough for an instant approval. Three or more cost as much as "I'm not sure", and the custodian is asked to compare the texts. Our first version missed this: a reviewer hid four common marks in one sentence and reached strong evidence in 17.4% of simulated cases. Now that sentence never does. Somebody who knows which answers are most common still reaches strong in 5% to 6%.

**What if the owner uses other words than the finder?**
An answer is only marked wrong when it contradicts the finder: another colour, another number, no instead of yes. "Photo of my puppy" for "a dog" costs nothing, and the custodian is asked to compare. This also helps strangers, and we say so: a wrong text answer often costs them nothing.

**What about someone who handled the item?**
We cannot tell that person from the owner. In the simulation, someone who held it briefly reaches strong evidence in 14.7% of cases, with or without the blur, and 7.1% have answers good enough for an instant approval. What helps: the custodian sees all claims together, the claimant shows campus ID when staff ask, every step is recorded, and a lost report written before the item was found counts extra.

**What if the real owner forgets?**
"I'm not sure" costs less than an answer that is clearly wrong, such as another colour. In the simulation, forgetful owners reach strong evidence in only 46.6% of cases. So the page says "Not enough evidence yet" and tells staff to ask more. It never says "fraud".

**Can an impostor try many times?**
A second try on the same item from the same account can never show as strong, and the number of claims per day is limited. A second account counts as a new person, but it is never approved at once, because the item was claimed before. Accounts need a campus email.

**Can staff cheat?**
A custodian who reported the item, or who has their own open claim on it, cannot see the answers or decide any claim on it. If they claim an item themselves, or received or moved it at the desk before they left the job, their right answers earn no points, and the reviewer sees that they work at the desk. Another custodian has to. If a desk has only one custodian, that check does not exist. We say so in the documentation.

**Who sees my data?**
Item texts, and photos you agree to share, go to Jina for matching. A found photo goes to OpenAI only if you ask for suggestions. Secret questions, answers and claims go to neither. They are encrypted on our server.

**Is the blur only CSS? Can I open the picture in a new tab?**
Try it. The server makes the blurred file: 8 by 8 grey dots, enlarged. The details are not in the file. You can still see if an item is light or dark.

**Is this running for real?**
Say what is true on the day. When this was written, database migrations 0014, 0015 and 0016, which contain the ownership checks, matching v3 and receiving items at the desk, had not been applied to a real database. Neither had 0017, instant approval. The demo has them. The [release steps](deployment.md) are written down.

**Is this demo real or prepared?**
The pages, the database functions and the rules are the real ones. The people are invented and the AI answers are simulated, so the demo works without internet. That is why we never quote match scores from it.

## 6. Do not claim that it is new, yet

A real literature check has not been done. Do one before the viva and write down what you find. Search in Google Scholar, IEEE Xplore and the ACM Digital Library:

- `"lost and found" system image matching campus`
- `"lost and found" ownership verification`
- `"lost property" claim verification questions`
- `knowledge-based authentication question guessability`
- `"security questions" secrecy memorability` (a large body of work on why such questions fail)
- `"challenge questions" public information leakage`
- `information leakage aware authentication scoring`
- `lost and found Sinhala Tamil matching`, `code-mixed Sinhala English retrieval`

Also look at how existing services check owners: campus offices, airports, and products such as Chargerback, Crowdfind, iLost and NotLost. For each, write one line: does it show the photo to the claimant, and does it know what the claimant has already seen?

Until then, say: "We did not find this in the systems we looked at", and name the systems you did look at.

## 7. If something breaks

| Problem | Do this |
| --- | --- |
| A page is slow | Talk. The first visit to a page compiles it. That is why you opened them before. |
| A page shows an error | Reload once. Then go on with the screenshots. |
| The demo stopped | Run `npm run demo` again. It takes about a minute and starts fresh. |
| No internet | Nothing changes, apart from the font. |
| The PIN is refused | Reload Nethmi's page and read it again. After five wrong tries, press **Make a new PIN**. |
| You used up the story | The calculator is ready in **Claims to check**: Nethmi's claim waits, and Sahan's rejected one is on the same page. |
| The computer fails | Show the screenshots from `.demo/rehearsal` on another computer. Say that they are from a rehearsal. |

Never switch to the live site as a backup. It has real data, and you would be testing it in front of the examiners.

To show the points and badges, use the [rewards walkthrough](rewards-viva-walkthrough.md).
