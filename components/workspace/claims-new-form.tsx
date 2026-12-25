"use client"

import { useRouter } from "next/navigation"
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  PaperPlaneTiltIcon,
  PencilSimpleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react"
import { submitClaim } from "@/app/workspace/(workspace)/claim-actions"
import { ChoiceField } from "@/components/ui/choice-field"
import { Input, Textarea } from "@/components/ui/text-controls"
import { useTranslator } from "@/lib/i18n/client"
import { CLAIM_TEXT_LIMIT } from "@/lib/claims/model"
import type { ClaimSource } from "@/lib/claims/model"
import { DETAIL_ANSWER_LIMIT } from "@/lib/ownership/model"
import type { ChallengeQuestion } from "@/lib/ownership/model"
import { cn } from "@/lib/utils"
import { answerText, CLAIM_COLORS } from "./claims-answers"
import { Action, Callout, ChoiceCard, Field, fieldA11y, Stepper } from "./ui"
import styles from "./claims-new.module.css"

/** The answer is kept while `unsure` is on, so it comes back, but it is not shown or sent. */
type Draft = { answer: string; custom: boolean; unsure: boolean }

const isSwatch = (value: string) => CLAIM_COLORS.some((color) => color.value === value)
const subscribe = () => () => {}

/** Starts from what was typed before, so an error never costs the claimant their answers. */
function firstDraft(question: ChallengeQuestion, values?: Record<string, string>): Draft {
  // A colour is sent as a swatch and a text field with the same name; one of them is empty.
  const answer = values?.["answer:" + question.id]?.split("\n").find(Boolean) ?? ""
  return {
    answer,
    custom: question.kind === "color" && answer !== "" && !isSwatch(answer),
    unsure: Boolean(values?.["unsure:" + question.id]),
  }
}

/**
 * One question at a time. Without JavaScript every step is on one page and the form posts
 * normally, so nothing here is needed to send a claim.
 */
export function NewClaimForm({
  id,
  source,
  questions,
  lostReports,
}: {
  id: string
  source: ClaimSource
  questions: ChallengeQuestion[]
  lostReports: { id: string; title: string; eventDate: string }[]
}) {
  const { t } = useTranslator()
  const router = useRouter()
  const [result, action, pending] = useActionState(submitClaim, {})
  const ready = useSyncExternalStore(subscribe, () => true, () => false)
  const { values } = result

  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(questions.map((question) => [question.id, firstDraft(question, values)]))
  )
  const [statement, setStatement] = useState(values?.evidence ?? "")
  const [lostId, setLostId] = useState(() => {
    const wanted = values?.lostId ?? source.sourceId
    return lostReports.find((report) => report.id === wanted)?.id ?? ""
  })
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<Record<string, string>>(result.error?.fields ?? {})
  const [seen, setSeen] = useState(result)
  const [dismissed, setDismissed] = useState(false)
  const root = useRef<HTMLFormElement>(null)
  const [moves, setMoves] = useState(0)
  /** The answers were on the check step, so a corrected one goes straight back there. */
  const [reviewed, setReviewed] = useState(false)

  const asked = questions.length
  const more = asked
  const check = asked + 1
  const draftOf = (question: ChallengeQuestion) => drafts[question.id] ?? firstDraft(question)

  function stepOfError(fields: Record<string, string>) {
    const question = questions.findIndex(({ id }) => fields["answer:" + id])
    if (question >= 0) return question
    return fields.evidence || fields.lostId ? more : null
  }

  if (seen !== result) {
    setSeen(result)
    setDismissed(false)
    const fields = result.error?.fields ?? {}
    setErrors(fields)
    const target = stepOfError(fields)
    if (target !== null) setStep(target)
    setMoves(moves + 1)
  }

  useEffect(() => {
    if (moves === 0) return
    const current = root.current?.querySelector<HTMLElement>("[data-step]:not([hidden])")
    const invalid = current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    const target =
      invalid instanceof HTMLFieldSetElement
        ? invalid.querySelector<HTMLElement>("input")
        : (invalid ?? current?.querySelector<HTMLElement>("h2"))
    target?.focus({ preventScroll: true })
    const box = root.current?.getBoundingClientRect()
    if (box && (box.top < 0 || box.top > window.innerHeight * 0.6))
      root.current?.scrollIntoView({ block: "start" })
  }, [moves])

  function show(next: number, fields = errors) {
    setErrors(fields)
    setStep(next)
    setMoves(moves + 1)
    if (next === check) setReviewed(true)
  }

  function change(question: ChallengeQuestion, next: Partial<Draft>) {
    setDrafts((all) => ({ ...all, [question.id]: { ...draftOf(question), ...next } }))
    clearError("answer:" + question.id)
  }

  function clearError(key: string) {
    if (!errors[key]) return
    setErrors(Object.fromEntries(Object.entries(errors).filter(([name]) => name !== key)))
  }

  /** What is missing on a step. The server checks everything again. */
  function problems(at: number): Record<string, string> {
    const question = questions[at]
    if (question) {
      const { answer, unsure } = draftOf(question)
      return unsure || answer.trim()
        ? {}
        : { ["answer:" + question.id]: t("errors.ownership.answerOrUnsure") }
    }
    const provesNothing =
      !statement.trim() && questions.every((item) => draftOf(item).unsure)
    return at === more && provesNothing
      ? { evidence: t("errors.action.enterAPrivateIdentifyingDetailUpTo") }
      : {}
  }

  function next() {
    const found = problems(step)
    if (Object.keys(found).length) show(step, found)
    else show(reviewed ? check : step + 1, {})
  }

  function send(form: HTMLFormElement) {
    const found = Object.assign({}, ...Array.from({ length: check }, (_, at) => problems(at)))
    const target = stepOfError(found)
    if (target !== null) return show(target, found)
    const data = new FormData(form)
    // Not the form's own action, because React empties the form after that.
    startTransition(() => action(data))
  }

  const groups = asked
    ? [t("claiming.stepQuestions"), t("claiming.stepMore"), t("claiming.stepCheck")]
    : [t("claiming.stepDescribe"), t("claiming.stepCheck")]
  const group = step < asked ? 0 : step === more ? groups.length - 2 : groups.length - 1
  const linked = lostReports.find((report) => report.id === lostId)
  const outdated = result.error?.message === t("errors.ownership.questionsChanged")

  const nav = (at: number) => (
    <div className={cn(styles.nav, "eq-form-actions")}>
      {at > 0 && (at === check || !reviewed) && (
        <Action variant="secondary" className={styles.stepButton} onClick={() => show(at - 1, {})}>
          <ArrowLeftIcon size={17} aria-hidden />
          {t("claiming.back")}
        </Action>
      )}
      {at < check && (
        <Action className={styles.stepButton} onClick={next}>
          {t(reviewed ? "claiming.backToCheck" : "claiming.next")}
          <ArrowRightIcon size={17} aria-hidden />
        </Action>
      )}
      {at === check && (
        <Action type="submit" className={styles.send} disabled={pending}>
          <PaperPlaneTiltIcon size={18} weight="fill" aria-hidden />
          {pending ? t("claiming.sending") : t("claiming.send")}
        </Action>
      )}
    </div>
  )

  const section = (at: number, name: string, children: ReactNode) => (
    <section
      key={name}
      className={styles.step}
      data-step={name}
      hidden={ready && step !== at}
      aria-labelledby={"claim-" + name + "-title"}
    >
      {children}
      {nav(at)}
    </section>
  )

  return (
    <form
      ref={root}
      className={styles.flow}
      action={action}
      noValidate
      data-ready={ready || undefined}
      onSubmit={(event) => {
        event.preventDefault()
        if (pending) return
        if (step < check) next()
        else send(event.currentTarget)
      }}
    >
      <input type="hidden" name="id" value={values?.id ?? id} />
      <input type="hidden" name="foundId" value={source.foundId} />
      <input type="hidden" name="sourceId" value={source.sourceId ?? ""} />
      <input type="hidden" name="candidateId" value={source.candidateId ?? ""} />

      <div className={styles.progress}>
        <Stepper steps={groups} current={group} label={t("claiming.steps")} />
      </div>

      {result.error && !dismissed && (
        <div className={styles.formError}>
          <Callout
            tone="warning"
            live
            title={result.error.message}
            action={
              outdated ? (
                <Action
                  variant="secondary"
                  onClick={() => {
                    setDismissed(true)
                    setReviewed(false)
                    show(0, {})
                    startTransition(() => router.refresh())
                  }}
                >
                  {t("claiming.loadQuestions")}
                </Action>
              ) : undefined
            }
          />
        </div>
      )}

      {questions.map((question, at) =>
        section(
          at,
          "question-" + question.id,
          <Question
            question={question}
            position={t("claiming.questionOf", { current: at + 1, total: asked })}
            draft={draftOf(question)}
            error={errors["answer:" + question.id]}
            onChange={(next) => change(question, next)}
          />
        )
      )}

      {section(
        more,
        "more",
        <>
          <header className={styles.heading}>
            <h2 id="claim-more-title" tabIndex={-1}>
              {t(asked ? "claiming.moreTitle" : "claiming.describeTitle")}
            </h2>
            <p>{t(asked ? "claiming.moreDetail" : "claiming.describeDetail")}</p>
          </header>
          <Field
            id="claim-evidence"
            label={t(asked ? "claiming.statement" : "claiming.statementRequired")}
            hint={t("claiming.statementHint")}
            error={errors.evidence}
            required={!asked}
            optional={asked > 0}
          >
            <Textarea
              {...fieldA11y("claim-evidence", errors.evidence, true)}
              name="evidence"
              rows={asked ? 4 : 6}
              maxLength={CLAIM_TEXT_LIMIT}
              aria-required={!asked || undefined}
              value={statement}
              onChange={(event) => {
                setStatement(event.target.value)
                clearError("evidence")
              }}
            />
          </Field>
          {lostReports.length > 0 && (
            <Field
              id="claim-report"
              label={t("claiming.linkReport")}
              hint={t("claiming.linkReportHint")}
              error={errors.lostId}
              optional
            >
              <ChoiceField
                {...fieldA11y("claim-report", errors.lostId, true)}
                name="lostId"
                value={lostId}
                onValueChange={(value) => {
                  setLostId(value)
                  clearError("lostId")
                }}
                options={[
                  { value: "", label: t("claiming.noReport") },
                  ...lostReports.map((report) => ({
                    value: report.id,
                    label: report.title + " · " + report.eventDate,
                  })),
                ]}
              />
            </Field>
          )}
        </>
      )}

      {section(
        check,
        "check",
        <>
          <header className={cn(styles.heading, styles.scripted)}>
            <h2 id="claim-check-title" tabIndex={-1}>{t("claiming.checkTitle")}</h2>
            <p>{t("claiming.checkDetail")}</p>
          </header>
          <dl className={cn(styles.summary, styles.scripted)}>
            {questions.map((question, at) => {
              const { answer, unsure } = draftOf(question)
              return (
                <SummaryRow
                  key={question.id}
                  label={question.question}
                  quiet={unsure}
                  value={unsure ? t("claiming.notSure") : answerText(t, answer)}
                  onChange={() => show(at, {})}
                />
              )
            })}
            <SummaryRow
              label={t(asked ? "claiming.statement" : "claiming.statementRequired")}
              quiet={!statement.trim()}
              value={statement.trim() || t("claiming.nothingAdded")}
              onChange={() => show(more, {})}
            />
            {lostReports.length > 0 && (
              <SummaryRow
                label={t("claiming.linkReport")}
                quiet={!linked}
                value={linked?.title ?? t("claiming.nothingAdded")}
                onChange={() => show(more, {})}
              />
            )}
          </dl>
          <Callout title={t("claiming.nextTitle")}>{t(questions.length ? "claiming.nextInstant" : "claiming.nextDetail")}</Callout>
        </>
      )}
    </form>
  )
}

function SummaryRow({ label, value, quiet, onChange }: {
  label: string
  value: string
  quiet?: boolean
  onChange: () => void
}) {
  const { t } = useTranslator()
  return (
    <div>
      <dt>{label}</dt>
      <dd data-quiet={quiet || undefined}>{value}</dd>
      <button
        type="button"
        className={styles.change}
        aria-label={t("claiming.changeAnswer", { question: label })}
        onClick={onChange}
      >
        <PencilSimpleIcon size={16} aria-hidden />
        <span aria-hidden>{t("claiming.change")}</span>
      </button>
    </div>
  )
}

function Question({ question, position, draft, error, onChange }: {
  question: ChallengeQuestion
  position: string
  draft: Draft
  error?: string
  onChange: (next: Partial<Draft>) => void
}) {
  const { t } = useTranslator()
  const { id, kind, options } = question
  const name = "answer:" + id
  const title = "claim-question-" + id + "-title"
  const field = "claim-answer-" + id
  const described = [field + "-hint", error && field + "-error"].filter(Boolean).join(" ")
  const choose = (answer: string) => onChange({ answer, custom: false, unsure: false })
  const picked = !draft.unsure && !draft.custom ? draft.answer : ""

  return (
    <>
      <header className={styles.heading}>
        <span className={styles.position}>{position}</span>
        <h2 id={title} tabIndex={-1}>{question.question}</h2>
      </header>

      {(kind === "choice" || kind === "color") && (
        <fieldset
          className={styles.options}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
        >
          <legend className="eq-sr-only">{question.question}</legend>
          <p id={field + "-hint"} className={styles.hint}>{t("claiming.chooseOne")}</p>
          <div className={kind === "choice" ? styles.choices : styles.colors}>
            {kind === "choice"
              ? options.map((option) => (
                  <ChoiceCard
                    key={option}
                    className={styles.choice}
                    name={name}
                    value={option}
                    title={option}
                    checked={picked === option}
                    onChange={() => choose(option)}
                  />
                ))
              : CLAIM_COLORS.map(({ value, key, swatch }) => (
                  <label key={value} className={styles.color}>
                    <input
                      type="radio"
                      name={name}
                      value={value}
                      checked={picked === value}
                      onChange={() => choose(value)}
                    />
                    <span className={styles.swatch} style={{ background: swatch }} aria-hidden />
                    <span>{t(`claiming.color.${key}`)}</span>
                  </label>
                ))}
          </div>
          {kind === "color" && (
            <div className={styles.otherColor}>
              <label htmlFor={field}>{t("claiming.otherColour")}</label>
              <Input
                id={field}
                name={name}
                autoComplete="off"
                maxLength={DETAIL_ANSWER_LIMIT}
                value={draft.custom && !draft.unsure ? draft.answer : ""}
                onChange={({ target }) =>
                  onChange({ answer: target.value, custom: target.value !== "", unsure: false })
                }
              />
            </div>
          )}
        </fieldset>
      )}

      {(kind === "number" || kind === "text") && (
        <div className={styles.typed}>
          <label className="eq-sr-only" htmlFor={field}>{t("claiming.yourAnswer")}</label>
          <Input
            id={field}
            name={name}
            className={kind === "number" ? styles.number : undefined}
            inputMode={kind === "number" ? "numeric" : undefined}
            autoComplete="off"
            maxLength={DETAIL_ANSWER_LIMIT}
            aria-labelledby={title}
            aria-invalid={error ? true : undefined}
            aria-describedby={described}
            value={draft.unsure ? "" : draft.answer}
            onChange={({ target }) => onChange({ answer: target.value, unsure: false })}
          />
          <p id={field + "-hint"} className={styles.hint}>
            {t(kind === "number" ? "claiming.numberHint" : "claiming.textHint")}
          </p>
        </div>
      )}

      {error && (
        <p id={field + "-error"} className={styles.error}>
          <WarningCircleIcon size={18} weight="fill" aria-hidden />
          {error}
        </p>
      )}

      <label className={styles.unsure}>
        <input
          type="checkbox"
          name={"unsure:" + id}
          checked={draft.unsure}
          onChange={({ target }) => onChange({ unsure: target.checked })}
        />
        <span>
          <strong>{t("claiming.notSure")}</strong>
          <small>{t("claiming.notSureDetail")}</small>
        </span>
      </label>
    </>
  )
}
