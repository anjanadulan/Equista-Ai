/**
 * Rules for approving a claim without waiting for staff. They can only approve: when one of
 * them says no, the claim waits for a custodian. No AI takes part, and the facts that the
 * database knows are checked in equista.approve_claim_instantly. See docs/ownership-proof.md.
 */
import { concepts, stems, words } from "../language/concepts.ts"
import { isProof } from "./model.ts"
import type { HiddenDetail, OwnershipAssessment } from "./model.ts"

/** Stored with every automatic approval. Change it together with a rule. */
export const INSTANT_RULE = "instant-v1"
/** Also checked in SQL, which knows how many questions there were. */
const FEWEST_PROOFS = 3

/**
 * Stricter than the strong band, which forgives a wrong or an unclear answer. An answer that
 * offers two things proves nothing here, however unusual they are.
 */
export const provesInstantly = ({ attempt, answers }: OwnershipAssessment) =>
  attempt === 1 &&
  answers.length >= FEWEST_PROOFS &&
  answers.every((answer) => isProof(answer) && answer.offers === 1)

// Terms of lib/language/vocabulary.ts, so every language it knows is covered.
const VALUABLE = new Set([
  "phone", "laptop", "tablet", "watch", "camera", "calculator", "earphones", "headphones",
  "speaker", "power bank", "hard drive", "usb drive", "wallet", "handbag", "cash", "bank card",
  "id card", "licence", "passport", "key", "keychain", "ring", "necklace", "bracelet",
  "earring", "medicine",
  // An ID card usually hangs on it, and "ID holder" is read as one.
  "lanyard",
])
/** Words the vocabulary has no item for. */
const VALUABLE_WORDS = new Set(
  words(
    "jewellery jewelry jewel ආභරණ ස්වර්ණාභරණ நகை gold රත්තරන් raththaran தங்கம் thangam " +
      "money mudal mudalu coin rupee rs lkr රුපියල් රුපියල කාසි rupiyal kaasi ரூபாய் ரூபா காசு kaasu kasu sim සිම් சிம்"
  )
)
const AMOUNT = /^(?:rs|lkr)\d+$/

/**
 * Whether the finder wrote about something valuable. Items get filed under the wrong category,
 * and a bottle can have keys tied to it.
 */
export const namesValuable = (texts: string[]) =>
  texts.some(
    (text) =>
      concepts(text).some(({ kind, term }) => kind === "item" && VALUABLE.has(term)) ||
      words(text).some(
        (word) => AMOUNT.test(word) || stems(word).some((stem) => VALUABLE_WORDS.has(stem))
      )
  )

/** What the secret questions say about the item. The wrong options of a choice say nothing. */
export const detailTexts = (details: HiddenDetail[]) =>
  details.flatMap(({ question, answers }) => [question, ...answers])
