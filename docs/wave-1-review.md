# EquistaAI Wave 1 review

> Historical reference only: this review describes the retired fixture prototype. The application now starts at `/workspace` with verified accounts and database records.

This review describes the original fixture walkthrough. For current Neon sign-in and test roles, see the [Wave 2 account walkthrough](../README.md#walk-through-the-campus-account-flow).

## Entry and navigation

Choose **Open Wave 1 demo** from the home page. The demo uses its own sign-in and registration screens under `/demo`. The sample sign-in passphrase is `equista-demo`. The existing Neon account routes remain available independently.

| Role | Workspace routes |
| --- | --- |
| All | `/demo/dashboard`, `/demo/sign-in`, `/demo/register` |
| Reporter | `/demo/search`, `/demo/reports`, `/demo/claims`, `/demo/inbox`, `/demo/rewards` |
| Custodian | `/demo/review`, `/demo/moderation` |
| Administrator | `/demo/admin/staff`, `/demo/admin/categories`, `/demo/admin/zones`, `/demo/admin/audit` |

Report, match, claim, and handover details have deep links beneath their workspaces. Signing in returns the user to the requested demo page. A role mismatch displays an access-restricted state. Demo controls switch sample accounts and replay loading, empty data, and one-shot failure states. Reset restores the seeded data.

## Review script

1. Continue as Maya Perera. Report a lost blue water bottle in the Library on November 24, 2026, at 10:00 AM. Edit it, open the possible match, and submit a private claim for Noah Silvaâ€™s found bottle.
2. Switch to Anika Fernando. Open the claim in the review queue and approve it with a reason. Record an incomplete attempt, then complete the handover. Review listing visibility in Moderation.
3. Switch to Noah Silva. Open the reward notification and check **100 points** and the **First Return** badge. Opening Mayaâ€™s direct claim link should show that the claim is unavailable.
4. Switch to Ravi Jayasinghe. Assign a sample staff role, add, rename, and retire a category, add a campus zone, and check the audit trail. The audit events omit raw evidence.
5. Repeat at mobile width. Tab through navigation and forms. Submit an empty report, trigger a failed save, and retry it. Open empty data and show the loading state through Demo controls.

## Decisions and verification

- The demo uses a typed fixture gateway and versioned tab session storage. All records are synthetic. Photo bytes and previews stay in memory. Server-side permissions, persistence, and matching are later Wave work.
- Public cards show the public description and generic item art. Claim evidence is available in the claimant and custodian views. An approved claim locks ordinary report edits and closure. A completed handover resolves competing pending claims.
- The finder earns 100 points per completed return. **First Return** unlocks with one return and **Campus Helper** with three. Rewards have no effect on ownership decisions.
- The role workspaces use charcoal navigation, an ivory canvas, collectible cards, and pink, yellow, lime, and blue panels. Original Pip and item art were generated with built-in ImageGen and exported as six transparent WebP files in `public/demo-art`. The image brief is recorded below.
- Next.js route type generation, TypeScript, focused ESLint, and seven fixture tests passed. The full walkthrough passed on the Next.js development server at 1440 Ã— 900 and 375 Ã— 812. It covered keyboard navigation, validation and failed-request retry, matching, private claims, approval, incomplete and completed handovers, rewards, moderation, inbox, and administration.

## Team feedback

Team review is pending. Record the role, route, viewport, observation, and decision before backend integration.

| Role | Route | Viewport | Observation | Decision |
| --- | --- | --- | --- | --- |
| | | | | |

<details>
<summary>ImageGen brief</summary>

Create a production-ready transparent PNG asset sheet for EquistaAI, an original campus lost-and-found collectible card web app. 3 columns by 2 rows, exactly equal cells, centered separated subjects with generous transparent gutters, no shadows extending into other cells, no letters or frame or graphic background. Top left: main character Pip, a full-body plump soft lime-green plush four-lobed star-like campus scout with rounded bean feet, a small dark happy embroidered face, oversized lilac crossbody bag and a tiny yellow zipper pull, tilted inquisitively in 3/4 view. Top middle: powder blue reusable water bottle with lid. Top right: lavender over-ear headphones. Bottom left: butter yellow umbrella folded with curved handle. Bottom middle: rose pink campus backpack. Bottom right: pastel green zippered pencil pouch. Each object styled as a cheerful tactile collectible with studio product photography, soft pleasant material textures, friendly curves. Icon sheet for an ivory, charcoal, pink, yellow, lime and periwinkle dashboard. Original designs, simple recognizable silhouettes. All six items clearly separated. No text, symbols, watermark, borders, grid lines, or backing material. Transparent background.

</details>
