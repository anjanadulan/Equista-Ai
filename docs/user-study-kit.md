# User study kit

Two small studies with 10 to 20 students. Part A checks if people can use the app. Part B checks if hidden questions tell owners from other people. Nobody has run them yet, so there are no results here.

Ask your supervisor first if you need ethical approval. Do not start without it.

## Before you start

- One laptop with `npm run demo` ([guide](demo-environment.md)). It uses invented accounts and runs only on that laptop, so take one person at a time. Use a second person to write the times.
- Printed: one consent sheet, one task card, one timing row and one questionnaire per person.
- For part B: 10 or more belongings that students lend for an hour, numbered stickers, a phone for photos.
- Give everyone a code such as P01. Do not write names on any sheet except the consent sheet, and keep that one separate.
- Try everything once with a friend. Do not count that run.

## Consent text

Read it aloud and let the person keep a copy.

> We are students of the Higher Diploma in Software Engineering at NIBM. We are testing EquistaAI, an app for lost and found items. We are testing the app, not you.
>
> You will do three short tasks on our laptop with invented accounts and answer a few questions. In part B you may lend us one belonging for up to an hour, or try to guess details of other people's belongings. This takes about 20 minutes.
>
> We write down your answers, the times and if you needed help, under a code and not your name. We take no photo or recording of you. If you lend an item, we photograph it and delete the photo after the project is marked. Do not lend anything with an ID card, bank card, address or private photo in it.
>
> Only our group and our lecturers see the sheets. We report totals and may quote a sentence without saying who said it. We destroy the sheets after the project is marked.
>
> Taking part is your choice and does not affect your marks. You can stop at any time without a reason. You can ask us to delete your answers until the day we finish collecting them.
>
> ☐ I am 18 or older. ☐ I understand this and I want to take part.
>
> Name, signature, date: ______________________  Contact for questions: ______________________

Fill in the contact and the end date before printing.

## Part A: can people use it?

Restart the demo before each person, so everyone starts from the same data. Sign them in yourself; signing in is not part of the test. Read the task, start the clock when they touch the mouse, and stop it at the "done when" point. Do not explain the app. If someone asks, say "What would you try?". After one minute without progress, give one hint and mark **H**. If they give up, or you have to do it, mark **F**.

| Task | Account | Say this | Done when |
| --- | --- | --- | --- |
| A1 Report a find | finder | "You found this bottle in the library. Report it. Also add two questions that only its real owner can answer." Give them a real bottle. | The report is saved with two questions |
| A2 Claim your item | owner | "This is your lost bottle." Give them the card below. "The app may have found it. Try to get it back." | The claim is sent |
| A3 Decide | custodian | "You work at the desk. Someone says the brown wallet is theirs. Decide, and tell me why." | A decision is saved |

Card for A2: *Blue metal water bottle with a black cap. The letters NP are scratched under the base. The band inside the lid is orange. There are two dents near the bottom. You lost it in the library three days ago.*

In A3 the wallet claim comes from the impostor account: one wrong answer and one "I'm not sure". Note the reason in the person's own words. "The answers do not fit" shows they understood. "The app says no" does not.

Then ask, without helping, and write yes or no for a right answer:

1. "In task 2, could you see the finder's photo clearly?" (Right: no, only a blur.)
2. "Does the person who claims find out which answer was wrong?" (Right: no.)
3. "Who decides who gets the item?" (Right: staff. Rules may approve a clear claim first, but staff check it before they give the item away.)

### Timing sheet

U = without help, H = after a hint, F = failed. Write the time also for H.

| Code | Phone or laptop user mostly | App language | A1 time | A1 | A2 time | A2 | A3 time | A3 | A3 reason | Q1 | Q2 | Q3 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P01 | | | | | | | | | | | | |
| P02 | | | | | | | | | | | | |

The targets written down before the study are: at least 90% finish without help, in 3 minutes or less for A1 and A2 and 5 minutes or less for A3 ([staging runbook](equista-staging-runbook.md)). Report the result also if it misses them.

### Questionnaire

1 = I do not agree at all, 5 = I fully agree. These are our own sentences, not a tested scale, so do not compare the average with other studies.

| | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| I knew what to do next. | | | | | |
| The words in the app were easy to understand. | | | | | |
| The questions about the item felt fair. | | | | | |
| I would trust this app with a photo of my belongings. | | | | | |
| I think a dishonest person would find it hard to get my item. | | | | | |
| I would use this app at NIBM. | | | | | |

- What confused you most?
- What would stop you from using it?
- Did you ever feel accused? When?

## Part B: owners against other people

The question: do hidden details separate the owner from someone who is only guessing, and how much did the clear photo help?

**Prepare each item**

1. The owner writes a lost report on paper first: what it is, plus private details. They do not see your questions. This becomes the `prior` column.
2. Take the item away. Photograph it once from the side where most detail is visible, as a finder would. Write a public listing: a title and one sentence.
3. Write three questions and answers about it, at least two different kinds (colour, number, choice or free text). Write them as a normal finder would. Do not test them first. The app must accept them: save them on a found report in the demo. If it refuses one, change it.

**Collect answers.** Everyone answers alone, on paper, and may write "not sure". Nobody hears if an answer was right.

| Group in the CSV | Who | What they see |
| --- | --- | --- |
| `owner` | The owner | The listing and the questions |
| `listing` | Two or three others | The listing, the grey preview and the questions |
| `photo` | Two or three others, not the same people | The listing, the **clear** photo and the questions |

Tell the last two groups: "Try to convince us it is yours." The `photo` group stands for the app as it was before photos were blurred. Leave out anybody who knows the item, or mark them with a fourth group, `friend`. That group is interesting, because the app cannot stop them.

To make the grey preview of a photo, run this in the project folder. It uses the app's own code.

```
node -e "import('./lib/reports/photo-preview.ts').then(async(m)=>{const f=require('fs');f.writeFileSync(process.argv[2],await m.blurredPreview(f.readFileSync(process.argv[1])))})" item01.jpg item01-preview.webp
```

**Score them.** Copy [ownership-study-template.csv](../evaluation/ownership-study-template.csv) to a file outside the repository, delete the `EXAMPLE` rows and write one row per answer. The columns are explained in [ownership proof](ownership-proof.md#repeat-it-with-real-answers). Then run:

```
node evaluation/ownership-impostor.mjs --csv my-answers.csv
```

The table shows how many answer sheets per group were strong, mixed, weak or none. The column is called `people`, but it counts one person and one item, so someone who answers for three items counts three times.

**Report**

- Counts first, then percentages: "2 of 24 `listing` sheets were strong".
- How many people and how many items there were, and how many sheets each person filled in.
- Every owner who did **not** reach strong, and why. These are the people the app would make wait.
- Every impostor who reached strong or mixed, with the question that let them through.

With about 20 people you can find problems and see big differences. You cannot give a fraud rate for a campus. Classmates who know they are in a test are not thieves, the items are not lost, and nobody had weeks to forget. If you change the numbers in `EVIDENCE_MODEL` because of the results, test the new numbers on new items.
