"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowRightIcon, BellIcon, PackageIcon } from "@phosphor-icons/react"
import {
  startTransition,
  useActionState,
  useOptimistic,
  type FormEvent,
  type ReactNode,
} from "react"
import { useFormStatus } from "react-dom"
import { ChoiceField } from "@/components/ui/choice-field"
import { useToast } from "@/components/ui/toast"
import { dismissWatch, saveWatch, stopWatch } from "@/lib/community/actions"
import type {
  CommunityInbox,
  Watch,
  WatchSuggestion,
} from "@/lib/community/model"
import { useTranslator } from "@/lib/i18n/client"
import { Action, Field, FormActions, Panel } from "./ui"
import styles from "./reporter-browsing.module.css"

export function CommunitySubmit({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus()
  const { t } = useTranslator()
  return (
    <Action type="submit" disabled={pending}>
      {pending ? t("common.saving") : children}
    </Action>
  )
}

type WatchChange =
  | { kind: "save"; form: FormData }
  | { kind: "stop" }
  | { kind: "dismiss"; id: string }

type WatchView = { watch: Watch | null; suggestions: WatchSuggestion[] }

function formatHour(hour: number) {
  return String(hour).padStart(2, "0") + ":00"
}

const hours = Array.from({ length: 24 }, (_, hour) => ({
  value: String(hour),
  label: formatHour(hour),
}))

function previewChange(state: WatchView, change: WatchChange): WatchView {
  if (change.kind === "dismiss") {
    return {
      ...state,
      suggestions: state.suggestions.filter(({ id }) => id !== change.id),
    }
  }
  if (change.kind === "stop") return { watch: null, suggestions: [] }
  const categoryId = String(change.form.get("category") ?? "") || null
  const zoneId = String(change.form.get("zone") ?? "") || null
  const from = change.form.get("quietFrom")
  const to = change.form.get("quietTo")
  const sameTopics =
    categoryId === state.watch?.categoryId && zoneId === state.watch?.zoneId
  return {
    watch:
      categoryId || zoneId
        ? {
            categoryId,
            zoneId,
            quietFrom: from ? Number(from) : null,
            quietTo: to ? Number(to) : null,
          }
        : null,
    suggestions: sameTopics ? state.suggestions : [],
  }
}

export function WatchlistPanel({
  watch,
  suggestions,
  categories,
  zones,
  notice,
}: Omit<CommunityInbox, "thanks"> & { notice?: string | string[] }) {
  const { t } = useTranslator()
  const router = useRouter()
  const toast = useToast()
  const [shown, preview] = useOptimistic({ watch, suggestions }, previewChange)
  const [operation, showOperation] = useOptimistic<WatchChange["kind"] | null>(
    null
  )
  const [, dispatch, pending] = useActionState(
    async (_: null, change: WatchChange) => {
      preview(change)
      showOperation(change.kind)
      try {
        if (change.kind === "dismiss") {
          if (!(await dismissWatch(change.id, true))) {
            toast({ message: "toast.watchDismissFailed", tone: "error" })
            return null
          }
          toast({ message: "toast.watchDismissed" })
          router.push("/workspace/inbox#campus-watch")
        } else {
          const status =
            change.kind === "save"
              ? await saveWatch(change.form, true)
              : await stopWatch(true)
          if (status === "invalid") {
            toast({ message: "toast.watchUpdateFailed", tone: "error" })
          } else if (status === "off") {
            toast({ message: "toast.watchOff" })
          }
          router.push("/workspace/inbox?watch=" + status + "#campus-watch")
        }
      } catch {
        toast({
          message:
            change.kind === "dismiss"
              ? "toast.watchDismissFailed"
              : "toast.watchUpdateFailed",
          tone: "error",
        })
      }
      return null
    },
    null
  )

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    startTransition(() => dispatch({ kind: "save", form }))
  }

  function stop() {
    if (pending) return
    dispatch({ kind: "stop" })
  }

  function dismiss(id: string) {
    if (pending) return
    dispatch({ kind: "dismiss", id })
  }

  const hoursOptions = [{ value: "", label: t("labels.notSet") }, ...hours]
  const category = categories.some((item) => item.value === watch?.categoryId)
    ? (watch?.categoryId ?? "")
    : ""
  const zone = zones.some((item) => item.value === watch?.zoneId)
    ? (watch?.zoneId ?? "")
    : ""
  const from = watch?.quietFrom?.toString() ?? ""
  const to = watch?.quietTo?.toString() ?? ""

  return (
    <div id="campus-watch" aria-busy={pending}>
      <Panel className={`eq-detail-panel ${styles.surface}`}>
        <div className={styles.communityHeading}>
          <span className={`${styles.inboxIcon} eq-pastel-mint`}><BellIcon size={22} aria-hidden /></span>
          <h2>{t("inbox.campusWatchlist")}</h2>
        </div>
        <p className="eq-helper">
          {shown.watch
            ? t("inbox.onNewPublicCampusListingsThatMatch")
            : t("inbox.offChooseACategoryOrZoneTo")}
        </p>
        {shown.watch?.quietFrom != null && shown.watch.quietTo != null && (
          <p className="eq-helper">
            {t("inbox.quietHoursRange", {
              from: formatHour(shown.watch.quietFrom),
              to: formatHour(shown.watch.quietTo),
            })}
          </p>
        )}
        {!pending && notice === "saved" && (
          <p className="eq-form-success" role="status">
            {t("inbox.yourWatchlistWasSaved")}
          </p>
        )}
        {!pending && notice === "off" && (
          <p className="eq-form-success" role="status">
            {t("inbox.watchlistOffYourPreferencesAndDismissalHistory")}
          </p>
        )}
        {!pending && notice === "invalid" && (
          <p className="eq-form-error" role="alert">
            {t("inbox.useAnAvailableTopicAndSetBoth")}
          </p>
        )}
        {shown.watch &&
          (shown.suggestions.length ? (
            <ul className="eq-list">
              {shown.suggestions.map((item) => (
                <li className={styles.watchRow} key={item.id}>
                  <Link
                    className={styles.watchLink}
                    href={"/workspace/search/" + item.id}
                  >
                    <PackageIcon size={20} aria-hidden />
                    <span>{item.title}</span>
                    <ArrowRightIcon size={16} aria-hidden />
                  </Link>
                  <form action={dismiss.bind(null, item.id)}>
                    <Action
                      type="submit"
                      disabled={pending}
                      variant="plain"
                      aria-label={t("inbox.dismissItem", { title: item.title })}
                    >
                      {t("inbox.dismiss2")}
                    </Action>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p>{t("inbox.noNewWatchlistSuggestionsRightNow")}</p>
          ))}
        <details className={styles.watchSettings} open={notice === "invalid" || undefined}>
          <summary>
            {shown.watch
              ? t("inbox.changeWatchlist")
              : t("inbox.setUpAWatchlist")}
          </summary>
          <form
            key={[category, zone, from, to].join(":")}
            onSubmit={save}
            className="eq-form eq-form-panel"
          >
            <p className="eq-helper">
              {t("inbox.changingTopicsStartsAFreshWatchAdd")}
            </p>
            <div className="eq-form-grid">
              <Field label={t("inbox.watchCategory")} id="watch-category">
                <ChoiceField
                  id="watch-category"
                  name="category"
                  defaultValue={category}
                  options={[
                    { value: "", label: t("inbox.noCategory") },
                    ...categories,
                  ]}
                />
              </Field>
              <Field label={t("inbox.watchZone")} id="watch-zone">
                <ChoiceField
                  id="watch-zone"
                  name="zone"
                  defaultValue={zone}
                  options={[{ value: "", label: t("inbox.noZone") }, ...zones]}
                />
              </Field>
              <Field label={t("inbox.quietHoursStart")} id="watch-from">
                <ChoiceField
                  id="watch-from"
                  name="quietFrom"
                  defaultValue={from}
                  options={hoursOptions}
                />
              </Field>
              <Field label={t("inbox.quietHoursEnd")} id="watch-to">
                <ChoiceField
                  id="watch-to"
                  name="quietTo"
                  defaultValue={to}
                  options={hoursOptions}
                />
              </Field>
            </div>
            <FormActions>
              <Action type="submit" variant="secondary" disabled={pending}>
                {pending && operation === "save"
                  ? t("common.saving")
                  : t("inbox.saveWatchlist")}
              </Action>
            </FormActions>
          </form>
        </details>
        {watch && (
          <form action={stop}>
            <Action type="submit" variant="plain" disabled={pending}>
              {pending && operation === "stop"
                ? t("common.saving")
                : t("inbox.turnOffWatchlist")}
            </Action>
          </form>
        )}
      </Panel>
    </div>
  )
}
