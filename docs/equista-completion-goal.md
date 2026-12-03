# Equista AI completion goal

**Goal:** Provide the campus lost-and-found workspace with real account and database flows: verified reports, matching, claims, and handover, with accessible shadcn forms and community rewards grounded in real returns.

**Scope:** Use the current Wave 1â€“6 implementation and the [community and rewards plan](equista-community-rewards-plan.md). Preserve the working tree. Do not commit or deploy as part of this goal.

| Workstream | Completion gate | State |
| --- | --- | --- |
| UI | Report, search, claim, and staff tools use accessible themed controls without changing server validation or keyboard paths. | Passed locally: Chromium keyboard and mobile controls. |
| Rewards | A verified handover awards an eligible finder once; duplicates, unauthorized reads, disputes, and reversals are tested. | Passed locally: disposable PostgreSQL 18 race and PGlite eligibility, dispute, and reversal tests. |
| Community | Private thank-you and campus progress use scoped server data; leaderboard participation defaults off and does not expose identities. Watchlists use only permitted public listings. | Passed locally: scoped thank-you, opt-in leaderboard, and permitted-listing tests. |
| Evaluation | Fixed item-level holdout, keyword/text/image/combined comparisons, missing-photo and no-match cases, and properly labeled latency and quality evidence. | Passed for the offline harness only; live provider quality remains unverified. |
| Release verification | Offline tests, type check, build, and reproducible acceptance checks with synthetic records. Document remaining live/staging requirements rather than marking them passed. | Passed locally: 45 Node checks, 3 Python checks, type check, and build. Two hosted database checks intentionally skipped. |

**Canonical entry:** `/workspace` opens the authenticated product, not a fixture gateway. Legacy `/demo` bookmarks redirect to their canonical path. See [setup and operator bootstrap](../README.md) and [staging checks](equista-staging-runbook.md).

**Pilot boundary:** Use simulated accounts and data for local verification. Real campus accounts, deployment, provider credentials, and a pilot with real participants require a separately verified staging setup and institutional approval. Voucher/cash rewards are not in this implementation.
