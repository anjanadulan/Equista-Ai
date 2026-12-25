# Evaluation of matching v3 in five kinds of writing

**Read this first.** Every text in this test was written by an AI model (Claude), not by students. The Sinhala, Tamil, Singlish and mixed texts have not been checked by native speakers. There are no photos. The results compare methods on the same synthetic texts. They are **not** the accuracy of Equista on a real campus.

## Result

On 24 groups of items that were not used for tuning:

- **v3 finds many more right items than v2.** It showed the right item for 180 of 192 lost reports (93.8%). v2 did so for 70 (36.5%).
- **v2 does not work for Sinhala or Tamil.** It found 0 of 76. v3 found 66 of 76.
- **v3 is worse than v2 at staying silent.** When the lost item was not in the system, v3 still suggested something for 12 of 48 reports (25%). v2 did so for 2 (4.2%). Without the invented dates, v3 rises to 16 of 48 (33.3%).
- **"Strong match" is less certain than planned.** The target was 95% right. On unseen items it was 128 of 142 (90.1%).

## What was tested

| | Calibration | Held-out |
| --- | --- | --- |
| Lookalike families | 16 | 24 |
| Found listings (English) | 64 | 96 |
| Lost reports with a right answer | 128 | 192 |
| Lost reports with no right answer | 32 | 48 |

- There are 160 items. Each has one English found listing and two lost reports in two different kinds of writing: English, Sinhala, Tamil, Singlish (Sinhala in Latin letters) or mixed (Sinhala or Tamil together with English, sometimes in Latin letters).
- Items come in families of lookalikes, such as four black umbrellas that differ in one detail. Most of the 80 reports without an answer are also lookalikes: same kind of item, other colour, brand or detail.
- A whole family is either calibration or held-out. A hash of the family name decides this. It was fixed before any text was sent to the model.
- Text vectors are real answers from `jina-embeddings-v5-omni-nano`, requested through the app's own code. They are stored in `vectors.json`, so reruns need no network.
- All methods are scored with the SQL in `db/migrations`, in a database in memory. The suggestions v3 shows are checked against what `publish_matching_candidates` saves.

## Methods

- **Old search** and **new search**: the title of the lost report is typed into the search box.
- **Embeddings alone**: text similarity from Jina, with a cutoff chosen on the calibration families.
- **v2**: `combined-v2` with its original cutoff. Its attributes came from a GPT call that could only pick from an approved English word list. Here the list is used directly, as in the wave 7 evaluation.
- **v2, new cutoff**: the same scores, with a cutoff chosen by the same rule as for v3. This shows whether v3 is better or just less strict.
- **v3**: `combined-v3` with the calibrated numbers.

## Held-out results

Hit@1 means the right item came first. Hit@5 means it was among the five shown. MRR is the average of 1/position, and 0 when it was not shown. Square brackets hold 95% intervals from 2,000 bootstrap samples of whole families.

| Method | Hit@1 | Hit@5 | MRR | False suggestions, no right answer |
| --- | --- | --- | --- | --- |
| Old search | 6.8% (13/192) [3.1–11.5] | 6.8% (13/192) [3.1–11.5] | .068 [.031–.115] | 0% (0/48) |
| New search | 59.9% (115/192) [53.1–66.7] | 84.4% (162/192) [80.2–88.5] | .689 [.636–.745] | 77.1% (37/48) [64.6–89.6] |
| Embeddings alone | 62.5% (120/192) [56.3–68.8] | 63.0% (121/192) [57.3–69.3] | .628 [.570–.688] | 31.3% (15/48) [16.7–45.8] |
| v2 | 36.5% (70/192) [31.3–41.7] | 36.5% (70/192) [31.3–41.7] | .365 [.313–.417] | **4.2%** (2/48) [0–12.5] |
| v2, new cutoff | 54.2% (104/192) [49.0–59.4] | 55.2% (106/192) [49.5–60.9] | .547 [.492–.602] | 31.3% (15/48) [14.6–47.9] |
| v3 | **93.8%** (180/192) [90.6–96.9] | **93.8%** (180/192) [90.6–96.9] | **.938** [.906–.969] | 25.0% (12/48) [12.5–37.5] |

The old search shows 0 false suggestions because it finds almost nothing. New search returns partial results on purpose: a person who searches can judge a list, so its false suggestions matter less than those of matching.

Differences on the same reports, in percentage points:

| | Hit@5 | False suggestions |
| --- | --- | --- |
| v3 minus v2 | +57.3 [51.6–63.0] | **+20.8** [10.4–33.3] (worse) |
| v3 minus v2 with a new cutoff | +38.5 [33.3–44.3] | −6.3 [−18.8 to 4.2] (no clear difference) |
| v3 minus embeddings alone | +30.7 [24.5–36.5] | −6.3 [−18.8 to 4.2] (no clear difference) |

So v3 is not just less strict. With a similar number of false suggestions, it finds many more right items than either.

### By language: Hit@5

| Method | English | Sinhala | Tamil | Singlish | Mixed |
| --- | --- | --- | --- | --- | --- |
| Old search | 19.5% (8/41) | 0% (0/37) | 0% (0/39) | 0% (0/37) | 13.2% (5/38) |
| New search | 95.1% (39/41) | 70.3% (26/37) | 69.2% (27/39) | 97.3% (36/37) | 89.5% (34/38) |
| Embeddings alone | **100%** (41/41) | 5.4% (2/37) | 35.9% (14/39) | 73.0% (27/37) | 97.4% (37/38) |
| v2 | 68.3% (28/41) | 0% (0/37) | 0% (0/39) | 16.2% (6/37) | 94.7% (36/38) |
| v2, new cutoff | 97.6% (40/41) | 0% (0/37) | 5.1% (2/39) | 70.3% (26/37) | 100% (38/38) |
| v3 | 97.6% (40/41) | **86.5%** (32/37) | **87.2%** (34/39) | **97.3%** (36/37) | **100%** (38/38) |

v3 intervals: English 92.5–100, Sinhala 75.7–96.8, Tamil 75.0–97.5, Singlish 91.7–100. Every v3 hit was in first place, so its Hit@1 is the same. Hit@1, MRR and the other intervals are in `results.json`.

In English, embeddings alone did one report better than v3. The gain of v3 is in Sinhala, Tamil and Singlish.

### By language: false suggestions

| Method | English | Sinhala | Tamil | Singlish | Mixed |
| --- | --- | --- | --- | --- | --- |
| Embeddings alone | 7/8 | 0/10 | 0/12 | 2/9 | 6/9 |
| v2 | 1/8 | 0/10 | 0/12 | 0/9 | 1/9 |
| v3 | 5/8 | 1/10 | 0/12 | 2/9 | 4/9 |

These groups have 8 to 12 reports each. They are too small to compare languages.

### The two labels in v3

| Label | Shown | Right item | Shown for reports with no answer |
| --- | --- | --- | --- |
| Strong match | 142 | 128 (90.1%) | 4 |
| Possible match | 170 | 52 (30.6%) | 15 |

About two of three "Possible" suggestions are wrong. The screens should keep saying "possible" and show the reasons.

### Without place and time

Places and times were drawn at random, but close together for reports about the same item. To see how much this helps, everything was scored again with one place and one time for all reports. This check was added after the first held-out run. Nothing was tuned on it.

| | Hit@1 | Hit@5 | False suggestions |
| --- | --- | --- | --- |
| v2 | 36.5% (70/192) | 36.5% (70/192) | 4.2% (2/48) |
| v3 | 92.2% (177/192) [89.1–95.3] | 93.8% (180/192) [90.6–96.9] | 33.3% (16/48) [18.8–47.9] |

v3 lowers a pair when the item was found more than two days before it was lost. That removed four of the false suggestions above. Dates in real reports may help more or less than this.

## How v3 fails

**The 12 missed items:** 5 Sinhala, 5 Tamil, 1 Singlish, 1 English.

- In 7 of them the item type was missing or did not agree, because `lib/language` did not know a word or read it as another item.
- In the other 5 the item type agreed, but the model saw little similarity between the texts.
- The model gives Sinhala the lowest similarity. In calibration, the middle value for the same item was .62 in Sinhala, .73 in Tamil and .88 in English.

An item and a colour were recognised in most reports, but not all:

| | English | Sinhala | Tamil | Singlish | Mixed |
| --- | --- | --- | --- | --- | --- |
| Item known | 43/49 | 39/47 | 42/51 | 40/46 | 45/47 |
| Colour known | 43/49 | 42/47 | 45/51 | 41/46 | 44/47 |

**The false suggestions** are mostly lookalikes with the same type and colour and one different detail: a black umbrella with a duck handle against other black umbrellas. v3 does not treat a different brand, print or handle as a contradiction.

## Calibration

`calibrate.mjs` tried 97 settings on the 16 calibration families. A number changed only if it improved the quality measure by at least .003. The measure is half MRR and half average precision over all pairs.

| Setting | Before | Now |
| --- | --- | --- |
| Text similarity that counts as 1 | .85 | .95 |
| Weight of colour | .20 | .30 |
| Factor for a different item type | .50 | .65 |
| Cutoff | .50 | .69 |
| Strong match | .75 | .79 |

- Quality went from .934 to .949. In a cross-check, the search was repeated four times without a quarter of the families. The new numbers were better on the left-out quarter each time.
- **Cutoff:** the plan was the best F1 score. On the calibration families that hid 16% of the right items. A missed item never goes home, while a wrong suggestion costs a look, so the rule was changed to F2, which counts finding the right item double. This happened before the held-out families were scored.
- **Strong:** the lowest score from which 95% of calibration pairs were right, rounded up.
- **Not calibrated:** photo weights and scales, place, time, shape and category. This data says nothing about them.
- The numbers were not changed after the held-out run, although the "Strong" target was missed. Changing them now would turn the held-out families into tuning data.

The cutoff is a choice, not a fact. On the calibration families:

| Cutoff | Right item shown | False suggestions | Wrong items per report |
| --- | --- | --- | --- |
| .50 | 96.1% | 71.9% | 1.13 |
| .60 | 96.1% | 46.9% | 0.59 |
| .70 | 90.6% | 21.9% | 0.29 |
| .75 | 79.7% | 9.4% | 0.11 |

## What this does not show

- **Real writing.** One AI model wrote both sides of every pair. Real reports are shorter, vaguer and sometimes wrong. The word lists in `lib/language` were also written with an AI model, so both may use the same words. The part of the lists about bottles, mugs, lunch boxes and bags had also been seen before the texts were written. This probably makes v3 look better than it is.
- **Photos.** None were tested: not photo similarity, not a photo against a description, not photo-only reports. The cutoff also applies to those pairs. As a small check, all 7 same-item pairs of the drawn pictures in `evaluation/ranking-photos` stay above it, and so do 9 of 17 lookalikes.
- **A big campus.** A report was compared with 96 found listings. More listings mean more lookalikes and more wrong suggestions.
- **Other languages for found listings.** They are all in English here.

Before anyone calls a number "campus accuracy", native speakers should correct the texts, and real lost and found reports with photos should be collected as described in [evaluation-corpus-protocol.md](evaluation-corpus-protocol.md). These held-out families have now been seen, so the next round of tuning needs new ones.

## Run it again

No network, database or key is needed. Everything runs in memory.

```bash
# Held-out results. Fails if any number differs from results.json (about half a minute).
node evaluation/multilingual/run.mjs

# Calibration. Writes calibration.json (about 5 minutes).
node evaluation/multilingual/calibrate.mjs

# Checks on the data, the split and the numbers in the migration.
node --test tests/evaluation-multilingual.test.mjs
```

After a change to a text, `node evaluation/multilingual/vectors.mjs` fetches the missing vectors. It sends only texts from `dataset.json` and reads only `JINA_API_KEY`, from the environment or `.env.local`.

After a change to the ranker or the word lists, `run.mjs` reports a difference. `run.mjs --record` saves the new numbers. Say in this document what changed and why, so the first result is not lost.
