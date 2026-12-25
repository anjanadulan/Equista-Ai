
# Photo-first reporting
- **Lost:** the owner writes the title, description, category, location and time. A private photo is optional; the form does not offer any OpenAI suggestions.
- **Found:** a photo and explicit approval to use it for matching are enough. Do not upload faces, ID cards, contact details or unrelated personal information. The image stays private in Equista: the finder sees it clearly, and owners of matching Lost reports see only a grey blur ([who sees what](ownership-proof.md#1-who-sees-a-photo)). It is sent for embedding only after approval. The place is not inferred. The timestamp is the submission time, and the finder can add details later.
- **Matching:** the worker compares the Found image embedding with the Lost description embedding in Jina's shared vector space. Placeholder text is not embedded. Since migration 0015 these pairs go through the same ranker as every other report ([details](match-feedback.md)). They still need two different owners, a plausible date (lost at most 45 days before and 2 days after the item was found) and current photo consent, and they are never called a strong match. A match is a suggestion, not proof of ownership.
- **Validation:** four synthetic item photos ranked their own descriptions first in a real provider comparison (pairs .626–.665, unrelated .348–.489); a pair with no other signal needs about .61 to be suggested. This is a smoke check, not a campus-wide accuracy estimate.

## The form

`/workspace/reports/new?kind=Lost` or `?kind=Found` opens one of two flows; without `kind` the page asks. The steps are in `components/workspace/report-form-model.ts`.

- **Lost:** what it is, where and when, extra details.
- **Found:** photo, what and where, secret questions, done. The report is saved after the second step, which can be skipped when there is a photo. `/workspace/reports/new/<id>` then offers the secret questions, so they never block a report.
- **Covering personal details:** the browser looks for faces and personal numbers and covers them ([how](#automatic-covers)). The finder checks the covers and can move, add or remove them. The browser paints them solid into a new JPEG and only that file is uploaded, also to the photo assistant.
- **Secret questions:** the page offers three questions that suit the item, and the finder writes the answers. With the photo assistant, its questions come first and are marked "Suggested by AI". The others are marked "Idea" and come from fixed rules in `lib/ownership/ideas.ts`, not from AI. Three good questions are the minimum for an [instant approval](ownership-proof.md#8-instant-approval).

## Automatic covers

Files: `components/ui/photo-check*.ts`, `public/photo-check/`. Report forms, the desk form and photo search use it.

- **Faces:** MediaPipe with the BlazeFace short-range model. The model only sees faces that fill about a fifth of its picture, so it also gets halves and quarters of the photo, in four directions.
- **Numbers and contact details:** tesseract.js reads the text, and fixed rules pick the lines with a Sri Lankan NIC number, phone number, student number, email address or bank card number. The whole line is covered. Two lines of a tilted card often share one larger cover. When the same number is read differently a second time, the cover can become much too large (2 of the 42 harder photos below); the person can make it smaller.
- **Cards:** a NIC or bank card number, or a face together with a student number, makes the app offer to cover the whole card.
- **On the device only:** the uncovered photo is not uploaded. All files come from our own site. MediaPipe normally sends usage data to Google, so it runs in a worker that can reach nothing but our site.
- **Never in the way:** the form works while the check runs. Continue, Publish, Save and Search wait for it. They stop once when there are new covers to look at, or when the check failed or was not finished: the form then asks the person to look for themselves, and the next press goes on. The person can skip the check, and it ends after 25 seconds. Leaving the page during the check saves nothing.
- **Large photos:** the check uses a copy of at most 1600 pixels. When the browser cannot draw the photo and the copy stays empty, the photo counts as not checked. This was tested by switching drawing off, not on a phone.
- **Size:** about 8.6 MB is downloaded when the first photo is chosen, and nothing before that. Later the browser asks only whether the files have changed. There is no extra switch for people on mobile data, but Skip works at any time.

### What it finds

Measured in December 2026 with Chrome on one Windows laptop, never on a phone. The cards and numbers are drawn and invented. The settings were tuned on the first row and partly on the second, so expect less with real photos. All rows were measured again on 26 December after the covers of tilted cards were corrected.

| Test | Result |
| --- | --- |
| Numbers on 60 drawn photos of cards and labels on a table: near, far, turned, blurred | 65 of 70 covered |
| Numbers on 42 harder drawn photos: real backgrounds, other fonts, perspective, uneven light, noise | 36 of 49 covered (NIC 11 of 14, student and phone number on student cards 9 of 14, bank card 3 of 7, phone 7 of 7, email 6 of 7) |
| Faces printed on 21 of those cards | 20 of 21 |
| Faces in 6 public-domain NASA photos, two of them groups of seven | 18 of 18 |
| False covers on 47 photos of ordinary items (14 real, 33 drawn) | 0 |
| Time for a photo | About 3 seconds, or 7 with a busy background and three checks at once. There, 3 of 42 were not finished in 25 seconds |

It misses cards on busy backgrounds, small or worn print, handwriting, and Sinhala and Tamil text. Names and addresses are not looked for, which is why it offers to cover the whole card. Faces that are very small, turned away or partly covered can be missed. The face photos are portraits and posed groups, and too few to say how it does for different people.

`node evaluation/photo-check.mjs` repeats the first test. It takes folders with your own photos for the others.

## Photo assistant (optional)

`suggestFromPhoto(formData)` in `lib/photo-assist/actions.ts` asks OpenAI to look at a found photo and suggest a title, category, colour and up to three hidden details for ownership checks. It also lists personal content it sees: a face, an ID card, a phone number or a document.

- It is off unless `OPENAI_API_KEY` is set. `OPENAI_PHOTO_MODEL` changes the model (default `gpt-6-luna`).
- The finder must agree first: the form sends `photoAssistConsent` with the value of `PHOTO_ASSIST_CONSENT`. This is separate from the consent for matching.
- The photo is re-encoded without metadata, at most 1280 pixels on the longest side, and sent with `store: false`. We save neither the photo nor the answer at this step. The finder checks and edits the form before anything is saved. When personal content is seen, the form shows a warning with a button to the cover tool.
- Suggestions that contain contact details or ID numbers, that repeat the title, that ask for yes or no, or that give their own answer away, are dropped. The rules cannot recognise every name, so the finder has to check.
- Text inside the photo cannot do more than fill these fields. The answer must fit a fixed form, and nothing is saved without the finder.
- It has only been tested with invented OpenAI responses. Try it with a real key before a demo ([how](demo-environment.md#photo-suggestions-with-a-real-key)).

## Rollout
1. Verify the matching Worker is attached to the intended Neon database, the scheduled dispatcher and queue are running, and Jina and the private Blob store are configured in that same environment. Do not use the repo's dev Worker name to assume it serves live Equista.
2. Deploy the compatible worker change before database migration 0013. In this order, existing reports keep working while the app's photo-only path is still disabled.
3. Apply migration 0013 on the intended database. The form remains on manual Found intake unless the reserved photo-only category and unknown-location zone are both present and active.
4. Verify with two approved accounts and synthetic data in an isolated environment: manually create a Lost description, add a Found photo with consent, wait for both background jobs to finish, then check **My reports → Possible matches** on both accounts. Revoke photo approval and confirm the old suggestion is removed. Only then enable it on the live database.
