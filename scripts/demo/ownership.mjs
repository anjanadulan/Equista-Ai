// Hidden details of found items and the answers given in claims (migration 0014).
import { demoId } from "./accounts.mjs"

const color = (question, answer) => ({ kind: "color", question, answer })
const text = (question, answer, ...also) => ({ kind: "text", question, answer, also })
const number = (question, answer) => ({ kind: "number", question, answer })
const choice = (question, answer, ...options) => ({ kind: "choice", question, answer, options })

const hiddenDetails = {
  "umbrella-found": [color("What colour is the thread on the repaired rib?", "Black")],
  "keys-found": [number("What number is stamped on one key?", "27")],
  "glasses-found": [text("Which letter is inside the left arm?", "N")],
  "backpack-found": [
    color("What colour is the umbrella cover in the front pocket?", "Blue"),
    text("Which subject are the printed notes about?", "Statistics", "Stats"),
  ],
  "calculator-found": [
    text("Which letters are scratched inside the battery compartment?", "NP"),
    choice("Which sticker is on the back?", "Star", "Heart", "Rocket", "Star", "Smiley"),
  ],
  "wallet-found": [
    color("What colour is the lining?", "Green"),
    choice("Which animal is in the photo inside?", "Dog", "Cat", "Dog", "Parrot", "Rabbit"),
  ],
  "charger-found": [color("What colour is the tape near the plug?", "Green")],
  "bottle-found": [
    text("Which letters are scratched under the base?", "NP"),
    color("What colour is the band inside the lid?", "Orange"),
    number("How many dents are near the bottom?", "2"),
  ],
  "umbrella-desk": [
    text("Which words are printed inside the strap?", "Lanka Rain"),
    color("What colour is the tape on the handle?", "Green"),
    number("How many ribs are bent?", "3"),
  ],
}

/** Answers in the order of the questions above. null means "I am not sure". */
const claimAnswers = {
  "claim-umbrella": ["black"],
  "claim-backpack": ["blue", "statistics"],
  "claim-calculator-wrong": ["KF", "Rocket"],
  "claim-calculator": ["NP", "Star"],
  "claim-wallet": ["black", null],
}

/**
 * Returns null when the migration is not applied. Otherwise uses the app's own checks,
 * sealing and scoring, so the seeded data is exactly what the forms would have saved.
 */
export async function createOwnershipSeed({ query, call, keys }) {
  const [{ applied }] = await query(
    "SELECT to_regclass('equista.ownership_details') IS NOT NULL AS applied"
  )
  if (!applied) return null
  const [{ parseHiddenDetails }, { sealClaimAnswers, sealDetails }, { assessOwnership }] =
    await Promise.all([
      import("../../lib/ownership/details.ts"),
      import("../../lib/ownership/sealed.ts"),
      import("../../lib/ownership/score.ts"),
    ])
  const saved = new Map()

  return {
    async saveDetails(actorId, report, source) {
      const rows = hiddenDetails[report]
      if (!rows) return
      const form = new FormData()
      rows.forEach(({ kind, question, answer, also = [], options = [] }, index) => {
        form.set("kind:" + index, kind)
        form.set("question:" + index, question)
        form.set("answer:" + index, answer)
        form.set("also:" + index, also.join("\n"))
        form.set("options:" + index, options.join("\n"))
      })
      const [{ texts }] = await query("SELECT equista.report_public_texts($1) AS texts", [demoId(report)])
      const parsed = parseHiddenDetails(form, { existing: [], publicTexts: texts, source })
      if (!parsed.ok)
        throw new Error(`Demo seed: hidden details of ${report}: ${JSON.stringify(parsed.problems)}`)
      const sealed = sealDetails(demoId(report), parsed.details, keys)
      await call("save_ownership_details", [
        actorId, demoId(report), null, parsed.details.length,
        sealed.ciphertext, sealed.nonce, sealed.keyVersion,
      ])
      saved.set(report, parsed.details)
    },

    /** The extra arguments of equista.submit_claim. */
    async answers({ actorId, claim, found, lost, statement }) {
      const [context] = await query(
        "SELECT * FROM equista.ownership_challenge($1, $2, $3, $4, NULL, NULL)",
        [actorId, demoId(claim), demoId(found), lost ? demoId(lost) : null]
      )
      const details = saved.get(found) ?? []
      const answers = details.map(({ id }, index) => ({
        id, answer: claimAnswers[claim]?.[index] ?? null,
      }))
      const assessment = assessOwnership({
        details,
        answers,
        statement,
        publicTexts: context.public_texts,
        priorTexts: context.prior_texts,
        otherTexts: context.other_texts,
        insider: context.insider,
        attempt: context.attempt,
      })
      const sealed = sealClaimAnswers(demoId(claim), { details, answers, assessment }, keys)
      return [
        context.stamp, context.attempt, details.length,
        sealed.ciphertext, sealed.nonce, sealed.keyVersion,
      ]
    },
  }
}
