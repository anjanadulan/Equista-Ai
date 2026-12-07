import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import { BellIcon, HeartIcon } from "@phosphor-icons/react/dist/ssr"
import { Action, Field, Panel } from "@/components/workspace/ui"
import { ChoiceField } from "@/components/ui/choice-field"
import {
  dismissWatch,
  saveWatch,
  sendThanks,
  stopWatch,
} from "@/lib/community/actions"
import {
  thanksPresets,
  type CommunityInbox,
  type ThanksPreset,
} from "@/lib/community/model"

export async function PrivateThanks({
  claim,
  preset,
}: {
  claim: string
  preset: ThanksPreset | null
}) {
  const { t } = await getTranslator()
  return (
    <div id="private-thanks">
      <Panel className="eq-detail-panel">
        <h2>
          <HeartIcon size={21} aria-hidden /> {" "}{t("inbox.thankYourFinder")}
        </h2>
        {preset ? (
          <p role="status">{t("inbox.sentNote", { note: t(`inbox.thanks.${preset}`) })}</p>
        ) : (
          <>
            <p className="eq-helper">
              {t("inbox.yourReturnIsVerifiedSendOnePrivate")}
            </p>
            <form action={sendThanks.bind(null, claim)} className="eq-form">
              <Field id="thanks-preset" label={t("inbox.chooseYourNote")}>
                <ChoiceField
                  id="thanks-preset"
                  name="preset"
                  defaultValue="grateful"
                  options={Object.entries(thanksPresets).map(
                    ([value]) => ({ value, label: t(`inbox.thanks.${value as ThanksPreset}`) })
                  )}
                />
              </Field>
              <div className="eq-form-actions">
                <Action type="submit" variant="secondary">
                  {t("inbox.sendPrivateThankYou")}
                </Action>
              </div>
            </form>
          </>
        )}
      </Panel>
    </div>
  )
}

const hours = [
  ...Array.from({ length: 24 }, (_, n) => ({
    value: String(n),
    label: String(n).padStart(2, "0") + ":00",
  })),
]
export async function CommunityPanels({
  data,
  notice,
}: {
  data: CommunityInbox
  notice?: string | string[]
}) {
  const { t, number } = await getTranslator()
  const hoursOptions = [{ value: "", label: t("labels.notSet") }, ...hours]
  const { thanks, watch, suggestions, categories, zones } = data
  const category = categories.some((c) => c.value === watch?.categoryId)
    ? (watch?.categoryId ?? "")
    : ""
  const zone = zones.some((z) => z.value === watch?.zoneId)
    ? (watch?.zoneId ?? "")
    : ""
  const from = watch?.quietFrom?.toString() ?? "",
    to = watch?.quietTo?.toString() ?? ""
  return (
    <>
      {thanks.length > 0 && (
        <Panel className="eq-detail-panel">
          <h2>
            <HeartIcon size={21} aria-hidden /> {" "}{t("inbox.privateThankYous")}
          </h2>
          <p className="eq-helper">
            {t("inbox.fromPeopleWhoGotTheirBelongingsBack")}
          </p>
          <ul>
            {(Object.keys(thanksPresets) as ThanksPreset[]).map((preset) => {
              const count = thanks.filter((t) => t.preset === preset).length
              return count ? (
                <li key={preset}>
                  “{t(`inbox.thanks.${preset}`)}”
                  {count > 1 && (
                    <span aria-label={t("inbox.notesCount", { count })}> ×{number(count)}</span>
                  )}
                </li>
              ) : null
            })}
          </ul>
          {thanks.length === 20 && <small>{t("inbox.showingYourLatest20Notes")}</small>}
        </Panel>
      )}
      <div id="campus-watch">
        <Panel className="eq-detail-panel">
          <h2>
            <BellIcon size={21} aria-hidden /> {" "}{t("inbox.campusWatchlist")}
          </h2>
          <p className="eq-helper">
            {watch
              ? t("inbox.onNewPublicCampusListingsThatMatch")
              : t("inbox.offChooseACategoryOrZoneTo")}
          </p>
          {watch && from && to && (
            <p className="eq-helper">
              {t("inbox.quietHoursRange", { from: from.padStart(2, "0") + ":00", to: to.padStart(2, "0") + ":00" })}
            </p>
          )}
          {notice === "saved" && (
            <p className="eq-form-success" role="status">
              {t("inbox.yourWatchlistWasSaved")}
            </p>
          )}
          {notice === "off" && (
            <p className="eq-form-success" role="status">
              {t("inbox.watchlistOffYourPreferencesAndDismissalHistory")}
            </p>
          )}
          {notice === "invalid" && (
            <p className="eq-form-error" role="alert">
              {t("inbox.useAnAvailableTopicAndSetBoth")}
            </p>
          )}
          {watch &&
            (suggestions.length ? (
              <ul className="eq-list">
                {suggestions.map((item) => (
                  <li className="eq-row" key={item.id}>
                    <Link
                      className="eq-row-text"
                      href={"/workspace/search/" + item.id}
                    >
                      {item.title}
                    </Link>
                    <form action={dismissWatch.bind(null, item.id)}>
                      <Action
                        type="submit"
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
          <details open={notice === "invalid" || undefined}>
            <summary>
              {watch ? t("inbox.changeWatchlist") : t("inbox.setUpAWatchlist")}
            </summary>
            <form
              key={[category, zone, from, to].join(":")}
              action={saveWatch}
              className="eq-form"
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
              <div className="eq-form-actions">
                <Action type="submit" variant="secondary">
                  {t("inbox.saveWatchlist")}
                </Action>
              </div>
            </form>
          </details>
          {watch && (
            <form action={stopWatch}>
              <Action type="submit" variant="plain">
                {t("inbox.turnOffWatchlist")}
              </Action>
            </form>
          )}
        </Panel>
      </div>
    </>
  )
}
