# Rewards viva: one return, one reversal

**Use a disposable demo database, not production.** Confirm its branch and auth configuration independently; a localhost URL is not proof of isolation. Apply the app migrations there and enable rewards before the handover. Use synthetic identities and a fictional item. Do not project campus emails, private clues, handover codes or student names.

1. **Start at Owlet.** On `/workspace/rewards`, opt in as a verified finder with no previous returns. Show **Owlet**, zero points, and **First Return** not yet earned. Submitting a found report alone must not change these.
2. **Complete the handover.** A different verified claimant claims the item; a verified Custodian checks the evidence, approves the claim and records a successful handover. Refresh the finder’s Rewards page. **First Return** is now earned, with a date, and the total is 10 points. The finder remains **Owlet**: **Scout** starts at two active returns.
3. **Reverse that credit.** Using an independent Custodian or Administrator who was not involved in the claim, dispute the credit, then reverse it. Refresh Rewards: **First Return** is no longer earned and the total is zero. The history retains the credit and its reversal; do not delete or rewrite either row.

**If there’s no review control in this build:** demonstrate step 3 with the isolated database regression, `node --test tests/community-rewards-db.test.mjs`. The supported review operation is `equista.review_reward`; a direct reversal without a prior dispute is rejected. Do not simulate a reversal by manually editing the ledger.

**Viva takeaway:** “Badges follow verified returns, not submissions. When a return stops counting, its recognition is recalculated.” This demonstrates reversal handling, not protection against every form of abuse.

**Translation review before a public pilot:** the new Sinhala and Tamil level and badge names, particularly “Owlet,” “Scout,” and “Owl of the Month,” should be reviewed by native-speaking campus volunteers in context.
