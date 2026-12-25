import { createHash, randomUUID } from "node:crypto"

import { contactPattern } from "../reports/validation.ts"
import {
  isUnsure,
  numbers,
  questionGivesAway,
  revealsAnswer,
} from "./compare.ts"
import {
  DETAIL_ANSWER_LIMIT,
  DETAIL_QUESTION_LIMIT,
  MAX_ACCEPTED_ANSWERS,
  MAX_CHOICE_OPTIONS,
  MAX_HIDDEN_DETAILS,
  MIN_CHOICE_OPTIONS,
} from "./model.ts"
import type {
  ChallengeAnswer,
  ChallengeQuestion,
  DetailKind,
  HiddenDetail,
} from "./model.ts"

export type DetailProblem =
  | "kind"
  | "question"
  | "questionRepeated"
  | "questionGivesAnswer"
  | "questionContact"
  | "answer"
  | "answerPublic"
  | "answerInQuestion"
  | "answerUnsure"
  | "answerNumber"
  | "alternatives"
  | "options"
  | "optionsContact"

export type AnswerProblem = "missing" | "length" | "number" | "option"

const KINDS: readonly string[] = ["choice", "color", "number", "text"]

const tidy = (value: unknown) =>
  typeof value === "string" ? value.trim().replace(/\s+/g, " ") : ""

const folded = (value: string) => value.normalize("NFKC").toLowerCase()

const validText = (value: string, limit: number) =>
  value.length > 0 && value.length <= limit && !value.includes("\u0000")

/** Trimmed, non-empty and different values of a repeated or multi-line field. */
function list(data: FormData, key: string, separator: RegExp) {
  const seen = new Map<string, string>()
  for (const field of data.getAll(key))
    if (typeof field === "string")
      for (const part of field.split(separator)) {
        const value = tidy(part)
        if (value && !seen.has(folded(value))) seen.set(folded(value), value)
      }
  return [...seen.values()]
}

/**
 * Reads up to four rows named `question:0`, `kind:0`, `answer:0`, `also:0` (other accepted
 * wordings), `options:0` (choices) and `id:0`. A row without a question and an answer is
 * skipped, so clearing a row removes the detail. Problems are keyed by field name.
 */
export function parseHiddenDetails(
  data: FormData,
  {
    existing,
    publicTexts,
    source,
  }: {
    existing: HiddenDetail[]
    publicTexts: string[]
    source: "finder" | "custodian"
  }
) {
  const problems: Record<string, DetailProblem> = {}
  const rows: { index: number; detail: HiddenDetail }[] = []

  for (let index = 0; index < MAX_HIDDEN_DETAILS; index++) {
    const question = tidy(data.get("question:" + index))
    const answer = tidy(data.get("answer:" + index))
    if (!question && !answer) continue

    const kind = tidy(data.get("kind:" + index))
    if (!KINDS.includes(kind)) {
      problems["kind:" + index] = "kind"
      continue
    }
    const others = list(data, "also:" + index, /[\n,]/).filter(
      (value) => folded(value) !== folded(answer)
    )
    const choices = kind === "choice" ? list(data, "options:" + index, /\n/) : []
    if (
      kind === "choice" &&
      answer &&
      !choices.some((option) => folded(option) === folded(answer))
    )
      choices.push(answer)

    const content = {
      kind: kind as DetailKind,
      question,
      answers: kind === "choice" ? [answer] : [answer, ...others],
      options: choices,
    }
    const previous = existing.find(({ id }) => id === data.get("id:" + index))
    // A claimant's answer is tied to this id, so a changed question gets a new one.
    const unchanged =
      previous &&
      previous.kind === content.kind &&
      previous.question === content.question &&
      JSON.stringify(previous.options) === JSON.stringify(content.options)
    const detail: HiddenDetail = {
      id: unchanged ? previous.id : randomUUID(),
      ...content,
      source: unchanged
        ? previous.source
        : data.get("source:" + index) === "assistant"
          ? "assistant"
          : source,
    }
    rows.push({ index, detail })

    if (!validText(question, DETAIL_QUESTION_LIMIT))
      problems["question:" + index] = "question"
    // Everyone who starts a claim reads the question and the options.
    else if (contactPattern.test(question))
      problems["question:" + index] = "questionContact"
    if (!validText(answer, DETAIL_ANSWER_LIMIT))
      problems["answer:" + index] = "answer"
    else if (kind !== "choice" && isUnsure(answer))
      problems["answer:" + index] = "answerUnsure"
    else if (kind === "number" && numbers(answer).size !== 1)
      problems["answer:" + index] = "answerNumber"
    if (
      detail.answers.length > MAX_ACCEPTED_ANSWERS ||
      others.some((value) => !validText(value, DETAIL_ANSWER_LIMIT)) ||
      (kind === "number" && others.some((value) => numbers(value).size !== 1))
    )
      problems["also:" + index] = "alternatives"
    if (
      kind === "choice" &&
      (choices.length < MIN_CHOICE_OPTIONS ||
        choices.length > MAX_CHOICE_OPTIONS ||
        choices.some((option) => !validText(option, DETAIL_ANSWER_LIMIT)))
    )
      problems["options:" + index] = "options"
    else if (choices.some((option) => contactPattern.test(option)))
      problems["options:" + index] = "optionsContact"
  }

  for (const { index, detail } of rows) {
    const question = "question:" + index
    const answer = "answer:" + index
    if (problems[question] || problems[answer]) continue
    const others = rows.filter((row) => row.index !== index)
    if (
      others.some(
        (row) =>
          row.index < index &&
          folded(row.detail.question) === folded(detail.question)
      )
    )
      problems[question] = "questionRepeated"
    else if (questionGivesAway(detail))
      problems[question] = "questionGivesAnswer"
    else if (revealsAnswer(detail, publicTexts))
      problems[answer] = "answerPublic"
    else if (
      revealsAnswer(
        detail,
        others.map((row) => row.detail.question)
      )
    )
      problems[answer] = "answerInQuestion"
  }

  return {
    details: rows.map(({ detail }) => detail),
    problems,
    ok: Object.keys(problems).length === 0,
  }
}

/**
 * The only shape a claimant receives. Options are ordered by a hash of the detail and the
 * option, so the order is the same on every visit and says nothing about how they were typed.
 */
export function challengeQuestions(details: HiddenDetail[]): ChallengeQuestion[] {
  const order = (id: string, option: string) =>
    createHash("sha256").update(JSON.stringify([id, option])).digest("hex")
  return details.map(({ id, kind, question, options }) => ({
    id,
    kind,
    question,
    options: options
      .map((option) => ({ option, key: order(id, option) }))
      .sort((a, b) => (a.key < b.key ? -1 : 1))
      .map(({ option }) => option),
  }))
}

/**
 * Reads `answer:<id>` and `unsure:<id>`. Problems describe the form only and never hint at
 * whether an answer is right.
 */
export function parseAnswers(data: FormData, details: HiddenDetail[]) {
  const problems: Record<string, AnswerProblem> = {}
  const answers = details.map(({ id, kind, options }): ChallengeAnswer => {
    const field = "answer:" + id
    const answer = tidy(data.get(field))
    if (
      data.get("unsure:" + id) ||
      (kind !== "choice" && answer && isUnsure(answer))
    )
      return { id, answer: null }
    if (!answer) problems[field] = "missing"
    else if (!validText(answer, DETAIL_ANSWER_LIMIT)) problems[field] = "length"
    else if (kind === "choice" && !options.includes(answer))
      problems[field] = "option"
    else if (kind === "number" && numbers(answer).size === 0)
      problems[field] = "number"
    return { id, answer }
  })
  const known = new Set(details.map(({ id }) => id))
  return {
    answers,
    problems,
    ok: Object.keys(problems).length === 0,
    /** The form was drawn from an older set of questions. */
    outdated: [...data.keys()].some(
      (key) => /^(?:answer|unsure):/.test(key) && !known.has(key.split(":")[1])
    ),
  }
}
