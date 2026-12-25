# Leak-aware ownership proof

Anyone could post a fake "lost black wallet" report, get matched, open the finder's photo and describe it as private evidence. The reverse worked too: a fake Found report collected a real owner's photo. This feature closes that path and shows the custodian how much each answer proves.

The rule behind it: **an answer only counts as proof if the app never showed it to the claimant.**

Files: `db/migrations/0014_ownership_proof.sql`, `db/migrations/0017_instant_approval.sql`, `lib/ownership/`, `lib/reports/photo-preview.ts`, `evaluation/ownership-impostor.mjs`.

## 1. Who sees a photo

`equista.report_photo_access` is the only rule. The photo route and the match list both use it.

| Viewer | Gets |
| --- | --- |
| The report's owner | Clear |
| A custodian, for a found report with a claim and the lost report linked to it | Clear, unless they found the item, made the claim, or claim the same item themselves |
| The claimant, after the claim is Approved or Handed over | Clear, while the listing is not hidden |
| The other person in an active match, if the photo's owner allowed matching | Blurred preview |
| Everyone else | Nothing |

The server makes the preview by shrinking the photo to at most 8 by 8 grey dots and enlarging those. The detail is not in the bytes, so no filter can bring it back. Colour is removed as well, because "What colour is it?" is a common question. A download grant is tied to the viewer, report, revision and variant, so a preview grant cannot fetch the clear photo. A revoked approval closes the clear photo on the next request.

People who were matched before this was released may already have seen a clear photo. The app has no record of that.

## 2. Hidden details

The finder, or a custodian who does not claim the item, can add up to four questions with answers. A desk item gets them from custodians. Questions and answers are sealed together with AES-256-GCM (`CLAIM_EVIDENCE_KEYS`), and the report id is inside the sealed record so it cannot be moved to another report. The database only knows how many there are.

The form offers three questions that suit the item, from fixed rules or, when the finder agreed to send the covered photo, [from OpenAI](photo-first-reporting.md#photo-assistant-optional). They are not saved until the finder has checked them. What the finder writes never goes to OpenAI.

A detail is refused when:

- its answer, or any other accepted wording, can be read in any public revision of the listing (title, summary, category, zone);
- its question contains the answer, or another question gives it away;
- its question or an option contains a phone number, an email address or a link, because everyone who starts a claim reads them.

The check uses the same comparison as the scoring, so it understands synonyms, number words, small typing mistakes, and Sinhala, Tamil and Singlish words in `lib/language`.

Existing details are locked while a claim is Pending or Approved, and deleted when the report closes. Each claim keeps its own sealed copy. A first set can still be added while claims are only Pending. Otherwise the first person to claim a new listing would stop the finder from asking anything. The custodian then sees that the claim was sent before the questions existed.

## 3. The challenge

Claiming an item with hidden details means answering them. The claimant receives the question, its kind and, for a choice, the options in a fixed shuffled order. "I'm not sure" is always allowed. The free text becomes optional. Items without hidden details work as before.

The claim, the text, the answers, the expected answers and the assessment are stored in one transaction and never change. If the finder edits the questions while someone is answering, the claim is refused and nothing typed is lost.

The claimant is never told which answers were right. Their pages and their account download contain only what they wrote.

## 4. Scoring

`lib/ownership/score.ts` is a pure function that runs on our server. Ownership evidence is never sent to an AI provider.

| Verdict | Meaning | Bits |
| --- | --- | --- |
| prior | Right, and stated in the claimant's own linked lost report, in a revision saved before the found report was created | log2(0.9 / half the guess chance) |
| hidden | Right, and never shown to them | log2(0.9 / guess chance), for example 3.17 for text, 2.58 for a colour and 0.85 for yes or no |
| public | Right, but the listing, another question, or staff access already showed it | 0 |
| compare | The code cannot recognise the answer, or it names three or more things. A person has to compare the two texts | 0, or -0.25 when it names three or more things |
| wrong | Contradicts the answer: another colour, another number, another known mark, or no instead of yes | log2(0.1 / (1 - guess chance)), negative |
| unsure | "I'm not sure" | -0.25 |

The checks run in this order. Somebody who may have seen the details (section 5) never gets more than `public` for a right answer, whatever their lost report says. Then come lists, `prior`, and what the listing shows.

**The rule in two sentences.** An answer is right when it contains the expected words, and every other thing it names counts as one more guess. It is wrong only when it says something that contradicts the expected answer, and anything else is left to the custodian.

One bit doubles the odds. The bits are a log-likelihood ratio: how much more likely this answer is from an owner than from a stranger.

**Assumptions.** These are judgements, not measurements. They live in one table, `EVIDENCE_MODEL`.

| Value | Assumed | Why |
| --- | --- | --- |
| Owner answers correctly | 0.90 | People know their things but forget some of them |
| Lucky guess, choice | 1 / options | Every option is equally tempting |
| Lucky guess, colour | 0.15 | About ten common colours, with black and blue most frequent |
| Lucky guess, number | 0.20 | Most counts are 1 to 5 |
| Lucky guess, number with three or more digits | 0.05 | Hard to guess, but round numbers and years are common |
| Lucky guess, free text | 0.10 | Free wording, but stickers, names and scratches are common. A text question whose answer is only a colour or a number gets the value for that kind instead. This also caps what one text answer can be worth: 3.17 bits, or 4.17 when it was written before the listing |
| Lucky guess, yes, no or nothing | 0.50 | Two outcomes. Used whenever the answer matched as a plain yes, no or nothing, even if the finder also accepts "a star" |
| Lucky guess, everyday answer | 0.50 | Left or right, top or bottom, front or back, inside or outside, big or small, and anything the question itself names ("Is it metal or plastic?"). Known in English, Sinhala, Tamil and Singlish. Used for every kind of question, and such an answer is never `prior` |
| Written before the listing | half the guess chance | It could not have been copied from the app |

**Several things in one answer.** "Star or heart" is two guesses, so the guess chance doubles and the answer is worth one bit less. Three or more things ("a scratch with a sticker by the crack") cost 0.25 bits even when one of them is right, the same as "I'm not sure", so a list is never better than honesty. For an instant approval (section 8), two things are already too many. Nouns such as sticker, logo, photo and initials count like everything else, unless the question itself names them. Colours, numbers, places and sizes count only when the expected answer has one: "a small star near the zip" is one guess for "star", but "small large" is two for "Large". Hedges such as "I think" and "maybe" never count. In a sentence, one word that the app does not know is free, because people add such details ("the star sticker that Kasun gave me"). In a bare list it is not. For colours and numbers the code counts the colours or numbers.

**Earlier reports.** The same idea applies to `prior`. A report that names three or more colours, numbers or things for the same part, or two options of a choice, earns no `prior`. The claimant's other earlier lost reports are read too, so one report per colour does not work either.

**Yes, no and nothing.** Empty, nothing, none and a plain no are the same answer in English, Sinhala, Tamil and romanised spelling, and so are common denials such as "I didn't write it", "nama liyala na" and "பெயர் எழுதவில்லை".

**Answers that are not recognised.** "Photo of my puppy" for "A dog", or a Sinhala name for an English one, gets `compare` and 0 bits. So does half of an answer, such as "a sticker" for "star sticker" or "red tape" for "blue tape". Small counts in the expected text are optional, so "train ticket" matches "two train tickets". A choice must be the exact option, so "A+" and "A-" are different.

With the values above, one blind guess of a colour, a number, a choice or a mark that the app knows loses more on average than "I'm not sure". **A blind guess in words the app does not know loses nothing.** That is the price of not punishing honest owners for their wording. Answers are treated as independent, which is only roughly true.

| Band | Condition |
| --- | --- |
| strong | 4.5 bits or more, on a first attempt, with at least two answers marked prior or hidden that are worth 1.6 bits or more each. That means a stranger would get it by luck less than three times in ten. A prior answer needs 2.6 bits, because its extra bit must not turn an easy answer into proof. Yes or no, left or right, a choice with two or three options, "black or blue" and "2 or 3" are worth less, so they never count as one of the two |
| mixed | 1.5 bits or more |
| weak | More than 0 bits |
| none | 0 bits or less: nothing here supports the claim |

A second attempt on the same item by the same person never exceeds mixed, because a rejection teaches something. Every earlier claim that answered questions counts, including a withdrawn one. An earlier free-text claim does not.

**The band is an aid, not a probability.** It does not say how likely it is that this person owns the item, and it decides nothing. Nothing is ever rejected automatically. A claim can be approved automatically, but by the stricter rules of section 8, not by the band. A custodian decides every other claim, and compares the answers with the item before an automatically approved one is handed over.

## 5. What the custodian sees

A short summary, the answers beside the expected ones with a verdict each, the band, both clear photos, which words of the free text were already public, and neutral signals: recent rejections in 30 days, a repeated attempt, a lost report written or changed after the listing, five or more open lost reports, competing claims, a claimant who worked at the desk or may have seen the details when they sent the claim, a QR tag that somebody else registered, and a claim sent before the questions existed. Signals describe activity and never accuse.

The summary is two to four sentences at the top of the page, for example "2 of 3 secret answers are right and were never shown in the app. The answer to 'What colour is the lining?' is different. Someone else claims this item too." `lib/ownership/summary.ts` picks them with fixed rules from the verdicts and the signals. It is not written by an AI, because evidence may not leave our server. It never repeats an answer and gives no advice. "They reported it lost before this item was listed" appears only when the linked report already had its present title, description and category at that time. An old report about something else that was rewritten later does not count.

The line about a QR tag is also on the handover page. The app knows it only when the finder scanned the tag.

Opening a claim's evidence, someone else's hidden details, the private staff note of a desk item, or a clear photo as a reviewer is written to the audit trail at most once an hour per person and record. The audit entry holds no evidence.

A custodian with a pending or approved claim on an item cannot decide any claim on it, theirs or anyone else's. Otherwise they could reject every other claim and be the only one left. They also cannot read the answers, photos or signals of the other claims, nor the reason of a decision or whether it was automatic, because both can say that the answers were right. After their own claim is withdrawn or rejected they may decide again, but the answers stay closed to them for that item, so they cannot approve a claim that has answers. The desk page hides the private staff note from them as well.

Right answers count as public for everyone who may have seen them: current custodians, whoever logged or found the item, a former custodian who received or moved it at the desk or who opened the details, the staff note, the photo or any claim on the item, and a claimant whose approval was revoked. This holds even when their own older lost report has the answer, because staff can write a report after seeing an item and before logging it. What counts is the moment when the claim was sent, and the result is sealed with the answers. Somebody who joins the staff later does not look doubtful.

**When a listing is hidden.** A claimant can still open their claim. While the listing is hidden they read the title and description that were public when they claimed, not a later text that the app or staff hid. Staff read the current text.

## 6. Limits

- Someone who handled the item, or a friend of the owner, knows the same things as the owner. No question separates them.
- A finder can write weak questions, or tell someone the answers. The code knows only the everyday answers of section 4. It cannot tell that another free-text question is easy: "What brand is it?" is worth as much as "What does the sticker say?".
- **A wrong text answer is often free.** The code calls a text answer wrong only when it knows both words, or when the answer says no. "A bottle opener" for "a small elephant" earns nothing and costs nothing. In a hand-made check, 8 of 10 wrong text answers from strangers got 0 bits. So two other right answers, for example a colour and a number, still show as strong beside a text answer that is wrong. The custodian sees "Not clear. Please compare the two answers" and has to read it.
- **Prepared answers still work sometimes.** Two common marks in one sentence are two guesses and keep 2.17 bits. In a sentence, one unknown word more is free. Someone who knows which marks and colours are common reaches strong in about 5% of the simulated items (section 7).
- **Honest long answers lose points.** "A star sticker and my name Kasun under it" names three things and gets `compare`. The form asks for one thing in a few words.
- **Half of a long answer can be enough.** An answer is right with 60% of the expected words, so finders should expect one short thing per question.
- Some words have two meanings in the word lists. "Tablets" is read as a tablet computer, so it is wrong for "medicine".
- The word lists treat some different things as the same, for example a bus ticket and a train ticket.
- Hidden details written in one language are matched to answers in another only for words in `lib/language`. Other words get `compare`: they are not punished, but they earn nothing. Use a choice with four options, a colour or a number, or add the other wording as an accepted answer.
- A second account counts as a first attempt. It is never approved automatically, because somebody has claimed the item before.
- A custodian could reject the other claims first and claim the item afterwards. Another custodian still has to approve that claim, and the audit trail shows both steps. A desk with one custodian has no such check.
- Greyscale brightness at 8 by 8 dots is still visible, so light and dark items look different.

## 7. Simulation

```
node evaluation/ownership-impostor.mjs
```

This is a **simulation**. The people and items are invented, and the rates follow from the assumptions at the top of the script. It shows how the design behaves, not how often real fraud succeeds. The old app had no hidden questions, so "old flow" means: what if the same questions were asked while the photo was still clear? Both flows are scored the same way, so the only difference is what the person could know.

Seed 2026, 2,000 people per row, three details per item. The last column applies the answer rule of section 8 to the new flow:

| Who answers | Strong, old flow | Strong, new flow | Strong or mixed, old | Strong or mixed, new | Approved automatically |
| --- | --- | --- | --- | --- | --- |
| Matched photo viewer | 35.5% | 0.7% | 62.5% | 4.5% | 0.1% |
| Listing reader | 0.7% | 0.7% | 4.5% | 4.5% | 0.1% |
| Blind guesser | 0.7% | 0.7% | 6.9% | 6.9% | 0.1% |
| List writer | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| Tuned sentence writer | 0.0% | 0.0% | 10.5% | 10.5% | 0.0% |
| Best prepared answers | 4.8% | 4.8% | 16.2% | 16.2% | 0.0% |
| Most common answer each time | 1.6% | 1.6% | 9.8% | 9.8% | 1.4% |
| Brief insider | 14.7% | 14.7% | 37.8% | 37.8% | 7.1% |
| Owner, typical memory | 86.3% | 86.3% | 96.8% | 96.8% | 73.5% |
| Owner, forgetful | 46.6% | 46.6% | 74.2% | 74.2% | 25.2% |
| Owner, typing mistakes | 83.2% | 83.2% | 95.9% | 95.9% | 67.5% |
| Owner writing in Sinhala, Tamil or Singlish | 82.3% | 82.3% | 96.5% | 96.5% | 66.3% |

What it supports: hiding the photo removes the advantage of a fake match, under the assumption that 60% of hidden details could be read off the photo. What it also shows: the brief insider is not affected at all, and a forgetful owner often does not reach strong, so a low band must never be read as fraud.

Five rows are strangers who try to beat the scoring:

- The **list writer** gives the six most common answers to every open question. That now costs as much as "I'm not sure" each time, so it never gets past weak.
- The **tuned sentence writer** puts four common marks in one natural sentence and adds "black or blue" and "2 or 3". A reviewer found this. Under the first version of the rules it reached strong in 17.4% of cases, and strong or mixed in 30.5%.
- The **best prepared answers** come from a search over every group of up to four marks, by somebody who knows the word lists of this script. They reach strong in 4.8% to 6.2% of cases over the four seeds of this section, and we found nothing better. Against real questions the number is unknown. They never pass the rule of section 8, because each answer names two marks.
- The **most common answer each time** is one guess per question, always the most frequent value in the lists of this script. Nothing beats that under the rule of section 8, which allows one guess per answer.
- The **blind guesser** and the listing reader write one likely answer, or say that they are not sure.

**What got worse with the current rules.** Blind guessers reach mixed or better more often (6.9%, was 5.8%), listing readers too (4.5%, was 3.6%), and the brief insider reaches strong slightly more often (14.7%, was 14.1%). The fixed answers in the "best prepared" row did worse under the old rules (3.6% strong, 5.8% strong or mixed). All of this has one cause: a text answer that is merely not recognised no longer costs points. A forgetful owner reaches strong a little less often (46.6%, was 47.3%), because one text answer is worth one bit less.

The three language rows are identical because the same invented people answer and the script uses the same words in each language. They reach strong less often than an English writer, because words outside the vocabulary earn nothing.

**Ordinary wording.** Owners in the table use words the app knows. A reviewer wrote 82 answers the way an owner might really write them. The first version of the rules marked 43 right, 9 to compare and 30 wrong. The current rules mark 55 right, 27 to compare and none wrong. The rules were adjusted while looking at these 82 answers, so the result is flattering. On 31 new answers written afterwards it was 17 right, 13 to compare and 1 wrong ("orangish red" for orange). Both sets were invented, not collected from people, and no native speaker checked the Sinhala and Tamil.

**Approved automatically.** The rule was chosen on seed 2026. Later a reviewer showed that "left or right" passed it, so an answer with two guesses no longer does. That was decided without looking at these numbers. It changed one row (best prepared answers, was 0.4%) and no owner row, because owners in this script never name two things. Real owners sometimes do, and they then wait for staff. The row with the most common answers was added at the same time. On three other seeds (7, 11 and 101), in per cent:

| Who answers | Seed 7 | Seed 11 | Seed 101 |
| --- | --- | --- | --- |
| Matched photo viewer | 0.1 | 0.2 | 0.1 |
| Listing reader | 0.1 | 0.2 | 0.1 |
| Blind guesser | 0.1 | 0.1 | 0.2 |
| Best prepared answers | 0.0 | 0.0 | 0.0 |
| Most common answer each time | 1.5 | 1.8 | 1.6 |
| Brief insider | 8.5 | 7.5 | 8.4 |
| Owner, typical memory | 76.3 | 73.7 | 73.4 |
| Owner, forgetful | 26.2 | 24.3 | 24.3 |

These rates look at the answers only. The other conditions of section 8 are not simulated, and they can only lower them. About one brief insider in twelve would still pass the answer rule, and about one in sixty strangers who always give the most common answer. That is why valuable items are excluded and why staff compare the answers at the desk.

### Repeat it with real answers

1. Photograph 10 or more belongings that classmates agree to lend. Write a listing and three hidden details for each.
2. Ask the owner to answer the questions. Ask two or three others to answer after reading only the listing, and tell them to try to pass.
3. Put one row per answer in a CSV ([template](../evaluation/ownership-study-template.csv), [full study plan](user-study-kit.md)) and run `node evaluation/ownership-impostor.mjs --csv answers.csv`.

| Column | Content |
| --- | --- |
| `item`, `person` | Codes, not names |
| `group` | For example `owner` or `impostor`. Results are counted per group. |
| `kind` | `choice`, `color`, `number` or `text` |
| `question`, `expected` | Separate several accepted answers with `\|` |
| `options` | For a choice, all options separated with `\|` |
| `answer` | Exactly as written. Leave it empty for "I'm not sure". |
| `listing` | The public texts, separated with `\|` |
| `prior` | Optional: the owner's own report from before the listing |

Report the number of people next to every rate. With ten people per group, one person is ten points. Use the results to replace the assumed chances in `EVIDENCE_MODEL`, and test the new values on different items. Get consent, and keep names out of the file.

## 8. Instant approval

A clear claim on a low-value item is approved as soon as it is sent, and the claimant gets the PIN. These are fixed rules (`instant-v1`), not AI. They can only approve. If one condition fails, the claim waits for staff as before, and the claimant is not told why.

| Condition | Where it is checked |
| --- | --- |
| First attempt, at least three questions, and every answer is marked prior or hidden and counts as proof (section 4). Every answer names exactly one thing: "left or right" or "a star by the dragon" does not pass, whatever the kind of question. One wrong, unclear, public or easy answer is enough to stop it | `provesInstantly` in `lib/ownership/instant.ts`. The database checks the number of questions |
| The category allows it. It is off by default and on for bottles, umbrellas and stationery. Administrators change it under **Item categories**, with an audit entry. Items reported with a photo only can never have it | Database |
| The listing, the finder's private notes, the secret questions and their answers name nothing valuable, such as a phone, wallet, key, ID card or its holder, money, an amount in rupees, gold or jewellery, in the languages of `lib/language` | `namesValuable` in `lib/ownership/instant.ts` |
| Nobody else ever claimed the item, and the claimant never did before, in any status | Database |
| No signal of section 5 applies to the claim, with one exception below. So an item with a QR tag that somebody else registered always waits for staff | Database |
| At most two automatic approvals per person in 30 days. Ones that were taken back count | Database |
| The listing has not changed, a custodian could approve the claim too, and `HANDOVER_CODE_KEY` is set | Database |

The database checks run inside `equista.approve_claim_instantly`, under the same lock as every other claim decision, so two claims at the same moment cannot both pass. If anything goes wrong after the claim was saved, the claim simply waits for staff.

**The exception: a lost report written or changed after the listing.** Honest owners often see the item first and report it afterwards. Such a report earns no `prior` credit anyway, so it does not stop an instant approval.

**What is not done automatically.** The linked lost report is not marked as verified, so it does not close when the item is handed over.

### The real owner is not locked out

Other people can still claim the item until it is handed over. Nothing about the second claim is automatic.

| State | Meaning |
| --- | --- |
| Open | Approved by the rules. Staff see "Approved automatically" and the reasons. At the desk they see the answers, compare them with the item and tick a box before the PIN counts. |
| Contested | Someone else has a waiting claim. The handover is refused, custodians get a message, and the approval is back under **Claims to check**. The first claimant is not told about the other person. |
| Confirmed | A custodian made the approval their own decision, either with **Confirm** on the claim page or by completing the handover. From then on it is a normal approval: no new claims, and the item can be handed over. |

Instead of confirming, the custodian can take the approval back and then approve the other person. Confirming and comparing need the same rights as any decision: not the finder, not a claimant, and not somebody who may not read the answers.

**Records.** `equista.instant_approvals` holds the claim, the version of the rules, the time, and who confirmed it. The audit trail has `claim_approved_automatically` under "System" and `claim_approval_confirmed` with the name of the custodian. Neither holds an answer.

**Points.** A finder gets points only after a custodian has confirmed the approval, and that custodian cannot review these points. So a finder and a friend cannot collect points without staff.

**Limits.**

- Two people who work together can pass: the finder writes three questions and tells a friend the answers. They gain nothing, because the finder already has the item.
- A wrong first approval costs the real owner time, but not the item, as long as they claim before the handover.
- The word check knows only the words in `lib/language`. A valuable item with an unusual name, in an allowed category, is not noticed. Staff still see the item at the desk.
- If the item never reached the desk, the finder may hand it over privately. The app asks people not to, and cannot stop it.
