import { getTranslator } from "@/lib/i18n/server"
import { HeartIcon } from "@phosphor-icons/react/dist/ssr"
import { Field, FormActions, FormHeader, Panel } from "@/components/workspace/ui"
import { ChoiceField } from "@/components/ui/choice-field"
import { sendThanks } from "@/lib/community/actions"
import { CommunitySubmit, WatchlistPanel } from "./watchlist-panel"
import styles from "./reporter-browsing.module.css"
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
      <Panel className={preset ? `eq-detail-panel ${styles.surface}` : "eq-form-panel"}>
        {preset ? (
          <h2><HeartIcon size={21} aria-hidden /> {t("inbox.thankYourFinder")}</h2>
        ) : (
          <FormHeader title={t("inbox.thankYourFinder")} description={t("inbox.yourReturnIsVerifiedSendOnePrivate")} icon={<HeartIcon size={21} />} />
        )}
        {preset ? (
          <p role="status">{t("inbox.sentNote", { note: t(`inbox.thanks.${preset}`) })}</p>
        ) : (
          <>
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
              <FormActions>
                <CommunitySubmit>{t("inbox.sendPrivateThankYou")}</CommunitySubmit>
              </FormActions>
            </form>
          </>
        )}
      </Panel>
    </div>
  )
}

export async function CommunityPanels({
  data,
  notice,
}: {
  data: CommunityInbox
  notice?: string | string[]
}) {
  const { t, number } = await getTranslator()
  const { thanks, watch, suggestions, categories, zones } = data
  return (
    <>
      {thanks.length > 0 && (
        <Panel className={`eq-detail-panel ${styles.surface}`}>
          <div className={styles.communityHeading}>
            <span className={`${styles.inboxIcon} eq-pastel-pink`}><HeartIcon size={22} aria-hidden /></span>
            <h2>{t("inbox.privateThankYous")}</h2>
          </div>
          <p className="eq-helper">
            {t("inbox.fromPeopleWhoGotTheirBelongingsBack")}
          </p>
          <ul className={styles.notes}>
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
      <WatchlistPanel watch={watch} suggestions={suggestions} categories={categories} zones={zones} notice={notice} />
    </>
  )
}
