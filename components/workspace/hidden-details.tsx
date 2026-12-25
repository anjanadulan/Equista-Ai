"use client"

import {
  EyeIcon,
  EyeSlashIcon,
  LockSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  XIcon,
} from "@phosphor-icons/react"
import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react"

import { saveHiddenDetails } from "@/app/workspace/(workspace)/(reporter)/reports/ownership-actions"
import { Input, Textarea } from "@/components/ui/text-controls"
import type { WorkflowResult } from "@/lib/claims/model"
import { useTranslator } from "@/lib/i18n/client"
import type { MessageKey } from "@/lib/i18n/messages"
import type { Idea } from "@/lib/ownership/ideas"
import {
  DETAIL_ANSWER_LIMIT,
  DETAIL_QUESTION_LIMIT,
  MAX_HIDDEN_DETAILS,
  type DetailKind,
  type HiddenDetail,
  type HiddenDetailsView,
} from "@/lib/ownership/model"
import { Action, Callout, Field, fieldA11y, FormFeedback } from "./ui"
import styles from "./hidden-details.module.css"

type SaveHiddenDetails = (
  state: WorkflowResult,
  data: FormData
) => Promise<WorkflowResult>

/** An instant approval needs three good answers. See docs/ownership-proof.md, section 8. */
const GOOD_COUNT = 3

const kindNames: Record<DetailKind, MessageKey> = {
  text: "secretQuestions.kindText",
  number: "secretQuestions.kindNumber",
  color: "secretQuestions.kindColor",
  choice: "secretQuestions.kindChoice",
}

const WRONG_ANSWERS = 3

type Row = {
  key: string
  id: string
  kind: DetailKind
  question: string
  answer: string
  also: string
  wrong: string[]
  /** Where an unsaved question came from: OpenAI, or an idea nobody has changed yet. */
  from?: "assistant" | "idea"
}

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase()

const newRow = (key: string, values: Partial<Row>): Row => ({
  key,
  id: "",
  kind: "text",
  question: "",
  answer: "",
  also: "",
  wrong: Array(WRONG_ANSWERS).fill(""),
  ...values,
})

function toRow(detail: HiddenDetail, suggested: boolean): Row {
  const [answer = "", ...others] = detail.answers
  const wrong = detail.options.filter((option) => !same(option, answer))
  return {
    key: detail.id,
    id: suggested ? "" : detail.id,
    kind: detail.kind,
    question: detail.question,
    answer,
    also: others.join(", "),
    wrong: Array.from(
      { length: Math.max(WRONG_ANSWERS, wrong.length) },
      (_, index) => wrong[index] ?? ""
    ),
    from: suggested ? "assistant" : undefined,
  }
}

/** The options in their saved order when nothing changed, so the server keeps the same question. */
function optionsOf(row: Row, saved: HiddenDetail[]) {
  const typed = row.wrong.map((option) => option.trim()).filter(Boolean)
  const before = saved.find(({ id }) => id === row.id)?.options
  const all = [...typed, row.answer.trim()]
  return before &&
    before.length === all.length &&
    before.every((option) => all.includes(option))
    ? before
    : typed
}

/**
 * Lets the finder or desk staff write up to four questions that only the owner can answer.
 * Pass `view` from getHiddenDetails(). It has its own heading, so the page does not need one.
 */
export function HiddenDetailsEditor({
  reportId,
  view,
  action = saveHiddenDetails,
  suggestions = [],
  ideas,
  onSaved,
}: {
  reportId: string
  view: HiddenDetailsView
  action?: SaveHiddenDetails
  /** Unsaved ideas from the photo assistant, shown when there are no questions yet. */
  suggestions?: HiddenDetail[]
  /** Questions that suit this kind of item, from ideasFor(). The finder only writes the answer. */
  ideas: Idea[]
  onSaved?: () => void
}) {
  const { t } = useTranslator()
  const heading = useId()
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState<"saved" | "removed" | null>(null)
  const { stamp, details, editable, unavailable } = view
  const writing = editable && !unavailable && (editing || !details.length)

  return (
    <section className={styles.root} aria-labelledby={heading}>
      <header className={styles.head}>
        <h2 id={heading}>
          <LockSimpleIcon size={22} weight="duotone" aria-hidden /> {t("secretQuestions.title")}
        </h2>
        <p>{t("secretQuestions.why")}</p>
      </header>

      {notice && !editing && (
        <Callout tone="success" live title={t(notice === "saved" ? "secretQuestions.saved" : "secretQuestions.removed")} />
      )}

      {unavailable ? (
        <Callout tone="warning" title={t("secretQuestions.unavailable")}>
          {t("secretQuestions.unavailableDetail")}
        </Callout>
      ) : writing ? (
        <DetailsForm
          key={stamp ?? "new"}
          reportId={reportId}
          view={view}
          action={action}
          suggestions={details.length ? [] : suggestions}
          ideas={ideas.map(({ name, kind }) => ({ kind, question: t(`secretQuestions.ideas.${name}`) }))}
          onCancel={details.length ? () => setEditing(false) : undefined}
          onSaved={(kept) => {
            setNotice(kept ? "saved" : "removed")
            setEditing(false)
            if (kept) onSaved?.()
          }}
        />
      ) : (
        <SavedDetails
          details={details}
          editable={editable}
          onEdit={() => {
            setNotice(null)
            setEditing(true)
          }}
        />
      )}
    </section>
  )
}

function SavedDetails({ details, editable, onEdit }: {
  details: HiddenDetail[]
  editable: boolean
  onEdit: () => void
}) {
  const { t } = useTranslator()
  const [shown, setShown] = useState(false)
  return (
    <>
      {details.length > 0 ? (
        <>
          <div className={styles.savedHead}>
            <strong>{t("secretQuestions.savedCount", { count: details.length })}</strong>
            <Action variant="plain" aria-pressed={shown} onClick={() => setShown(!shown)}>
              {shown ? <EyeSlashIcon size={18} aria-hidden /> : <EyeIcon size={18} aria-hidden />}
              {t(shown ? "secretQuestions.hideAnswers" : "secretQuestions.showAnswers")}
            </Action>
          </div>
          <ol className={styles.saved}>
            {details.map(({ id, question, answers }) => (
              <li key={id}>
                <span>{question}</span>
                {shown ? (
                  <strong>{answers.join(" / ")}</strong>
                ) : (
                  <span className={styles.masked}>
                    <span className="eq-sr-only">{t("secretQuestions.answerHidden")}</span>
                  </span>
                )}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className={styles.note}>{t("secretQuestions.none")}</p>
      )}
      {editable ? (
        <Action variant="secondary" className={styles.edit} onClick={onEdit}>
          <PencilSimpleIcon size={18} aria-hidden /> {t("secretQuestions.edit")}
        </Action>
      ) : (
        <Callout title={t("secretQuestions.locked")} icon={<LockSimpleIcon size={22} weight="fill" />}>
          {t("secretQuestions.lockedDetail")}
        </Callout>
      )}
    </>
  )
}

function DetailsForm({ reportId, view, action, suggestions, ideas, onCancel, onSaved }: {
  reportId: string
  view: HiddenDetailsView
  action: SaveHiddenDetails
  suggestions: HiddenDetail[]
  ideas: Pick<Row, "kind" | "question">[]
  onCancel?: () => void
  onSaved: (kept: boolean) => void
}) {
  const { t } = useTranslator()
  const saved = view.details
  const form = useRef<HTMLFormElement>(null)
  const focusRow = useRef<string | null>(null)
  const sequence = useRef(0)
  const [rows, setRows] = useState<Row[]>(() => {
    if (saved.length) return saved.map((detail) => toRow(detail, false))
    const suggested = suggestions.slice(0, MAX_HIDDEN_DETAILS).map((detail) => toRow(detail, true))
    return [
      ...suggested,
      ...ideas
        .slice(0, Math.max(0, GOOD_COUNT - suggested.length))
        .map((idea) => newRow(idea.question, { ...idea, from: "idea" })),
    ]
  })
  const [unanswered, setUnanswered] = useState(false)
  // Errors come back by position, so remember which row was at each position.
  const [sent, setSent] = useState<string[]>([])
  const [result, submit, pending] = useActionState(
    async (state: WorkflowResult, data: FormData): Promise<WorkflowResult> => {
      try {
        const next = await action(state, data)
        if (next.saved) onSaved(data.has("question:0"))
        return next
      } catch {
        return { error: { message: t("secretQuestions.failed") } }
      }
    },
    {}
  )
  const error = pending
    ? null
    : unanswered
      ? { message: t("secretQuestions.needAnswer") }
      : result.error ?? null

  useEffect(() => {
    if (!focusRow.current) return
    form.current
      ?.querySelector<HTMLElement>(`[data-focus="${focusRow.current}"]`)
      ?.focus()
    focusRow.current = null
  }, [rows])

  function change(key: string, values: Partial<Row>) {
    setUnanswered(false)
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...values } : row))
    )
  }

  function add(values: Partial<Row>) {
    const key = "new-" + ++sequence.current
    focusRow.current = key
    setRows([...rows, newRow(key, values)])
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    const data = new FormData()
    data.set("reportId", reportId)
    data.set("stamp", view.stamp ?? "")
    // Empty rows and ideas without an answer are not sent.
    const filled = rows.filter(
      (row) => row.answer.trim() || (row.from !== "idea" && row.question.trim())
    )
    if (rows.length && !filled.length) return setUnanswered(true)
    filled.forEach((row, index) => {
      data.set("id:" + index, row.id)
      data.set("kind:" + index, row.kind)
      data.set("question:" + index, row.question)
      data.set("answer:" + index, row.answer)
      if (row.from === "assistant") data.set("source:" + index, "assistant")
      if (row.kind === "choice")
        data.set("options:" + index, optionsOf(row, saved).join("\n"))
      else data.set("also:" + index, row.also)
    })
    setSent(filled.map(({ key }) => key))
    startTransition(() => submit(data))
  }

  const unused = ideas.filter(({ question }) => !rows.some((row) => same(row.question, question)))

  return (
    <form ref={form} className={styles.form} onSubmit={handleSubmit} noValidate>
      {!saved.length && <p className={styles.note}>{t("secretQuestions.aim")}</p>}
      {rows.some(({ from }) => from === "assistant") && (
        <p className={styles.note}>{t("secretQuestions.suggestionNote")}</p>
      )}
      {rows.length > 0 && (
        <ol className={styles.rows}>
          {rows.map((row, index) => (
            <DetailRow
              key={row.key}
              row={row}
              number={index + 1}
              disabled={pending}
              errorOf={(field) => {
                const position = sent.indexOf(row.key)
                return position < 0 ? undefined : error?.fields?.[field + ":" + position]
              }}
              onChange={(values) => change(row.key, values)}
              onRemove={() => {
                setUnanswered(false)
                const next = rows[index + 1] ?? rows[index - 1]
                focusRow.current = next ? next.key : "templates"
                setRows(rows.filter(({ key }) => key !== row.key))
              }}
            />
          ))}
        </ol>
      )}

      {rows.length < MAX_HIDDEN_DETAILS ? (
        <fieldset className={styles.templates} disabled={pending}>
          <legend>
            {t("secretQuestions.more")}
            {rows.length > 0 && (
              <small>{t("secretQuestions.countOf", { count: rows.length, max: MAX_HIDDEN_DETAILS })}</small>
            )}
          </legend>
          <div>
            {unused.map((idea) => (
              <button
                key={idea.question}
                type="button"
                className={styles.template}
                onClick={() => add({ ...idea, from: "idea" })}
              >
                <PlusIcon size={20} aria-hidden />
                {idea.question}
              </button>
            ))}
            <button type="button" className={styles.template} data-focus="templates" onClick={() => add({})}>
              <PencilSimpleIcon size={20} aria-hidden />
              {t("secretQuestions.own")}
            </button>
          </div>
        </fieldset>
      ) : (
        <p className={styles.note}>{t("secretQuestions.full")}</p>
      )}

      <FormFeedback error={error} />
      {(rows.length > 0 || saved.length > 0) && (
        <div className={styles.actions}>
          {rows.length > 0 ? (
            <Action type="submit" disabled={pending}>
              {t(pending ? "secretQuestions.saving" : "secretQuestions.save")}
            </Action>
          ) : (
            <Action type="submit" variant="danger" disabled={pending}>
              {t(pending ? "secretQuestions.saving" : "secretQuestions.removeAll")}
            </Action>
          )}
          {onCancel && (
            <Action variant="plain" disabled={pending} onClick={onCancel}>
              {t("secretQuestions.cancel")}
            </Action>
          )}
        </div>
      )}
    </form>
  )
}

function DetailRow({ row, number, disabled, errorOf, onChange, onRemove }: {
  row: Row
  number: number
  disabled: boolean
  errorOf: (field: string) => string | undefined
  onChange: (values: Partial<Row>) => void
  onRemove: () => void
}) {
  const { t } = useTranslator()
  const id = useId()
  const [open, setOpen] = useState(false)
  const questionError = errorOf("question")
  const answerError = errorOf("answer")
  const kindError = errorOf("kind")
  const alsoError = errorOf("also")
  const optionsError = errorOf("options")
  const expanded = open || Boolean(kindError || alsoError)

  return (
    <li className={styles.row}>
      <div className={styles.rowHead}>
        <strong>{t("secretQuestions.questionNumber", { number })}</strong>
        {row.from && (
          <span className={styles.from}>
            {t(row.from === "assistant" ? "secretQuestions.suggestion" : "secretQuestions.idea")}
          </span>
        )}
        <button
          type="button"
          className={styles.remove}
          disabled={disabled}
          aria-label={t("secretQuestions.remove", { number })}
          onClick={onRemove}
        >
          <XIcon size={18} aria-hidden />
        </button>
      </div>
      <div className={styles.pair}>
        <Field id={id + "-question"} label={t("secretQuestions.question")} error={questionError}>
          <Textarea
            {...fieldA11y(id + "-question", questionError)}
            className={styles.question}
            rows={2}
            value={row.question}
            placeholder={t("secretQuestions.questionPlaceholder")}
            maxLength={DETAIL_QUESTION_LIMIT}
            disabled={disabled}
            data-focus={row.question ? undefined : row.key}
            onChange={(event) =>
              onChange({
                question: event.currentTarget.value.replace(/\n/g, " "),
                from: row.from === "idea" ? undefined : row.from,
              })
            }
          />
        </Field>
        <Field
          id={id + "-answer"}
          label={t("secretQuestions.answer")}
          hint={t(row.kind === "number" ? "secretQuestions.answerNumberHint" : "secretQuestions.answerHint")}
          error={answerError}
        >
          <Input
            {...fieldA11y(id + "-answer", answerError, true)}
            value={row.answer}
            inputMode={row.kind === "number" ? "numeric" : undefined}
            maxLength={DETAIL_ANSWER_LIMIT}
            autoComplete="off"
            disabled={disabled}
            data-focus={row.question ? row.key : undefined}
            onChange={(event) => onChange({ answer: event.currentTarget.value })}
          />
        </Field>
      </div>

      {row.kind === "choice" && (
        <fieldset
          className={styles.wrong}
          aria-invalid={optionsError ? true : undefined}
          aria-describedby={optionsError ? id + "-options-error" : id + "-options-hint"}
          disabled={disabled}
        >
          <legend>{t("secretQuestions.wrong")}</legend>
          <small id={id + "-options-hint"}>{t("secretQuestions.wrongHint")}</small>
          <div>
            {row.wrong.map((value, index) => (
              <Input
                key={index}
                value={value}
                aria-label={t("secretQuestions.wrongNumber", { number: index + 1 })}
                maxLength={DETAIL_ANSWER_LIMIT}
                onChange={(event) => {
                  const wrong = [...row.wrong]
                  wrong[index] = event.currentTarget.value
                  onChange({ wrong })
                }}
              />
            ))}
          </div>
          {optionsError && (
            <small id={id + "-options-error"} className={styles.error}>{optionsError}</small>
          )}
        </fieldset>
      )}

      <details
        className={styles.more}
        open={expanded}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary>{t("secretQuestions.options")}</summary>
        <fieldset
          className={styles.kinds}
          disabled={disabled}
          aria-invalid={kindError ? true : undefined}
        >
          <legend>{t("secretQuestions.kind")}</legend>
          <div>
            {(Object.keys(kindNames) as DetailKind[]).map((kind) => (
              <label key={kind}>
                <input
                  type="radio"
                  name={id + "-kind"}
                  checked={row.kind === kind}
                  onChange={() => onChange({ kind })}
                />
                {t(kindNames[kind])}
              </label>
            ))}
          </div>
          {kindError && <small className={styles.error}>{kindError}</small>}
        </fieldset>
        {row.kind !== "choice" && (
          <Field
            id={id + "-also"}
            label={t("secretQuestions.also")}
            hint={t("secretQuestions.alsoHint")}
            error={alsoError}
            optional
          >
            <Input
              {...fieldA11y(id + "-also", alsoError, true)}
              value={row.also}
              autoComplete="off"
              disabled={disabled}
              onChange={(event) => onChange({ also: event.currentTarget.value })}
            />
          </Field>
        )}
      </details>
    </li>
  )
}
