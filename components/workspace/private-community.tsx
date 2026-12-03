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

export function PrivateThanks({
  claim,
  preset,
}: {
  claim: string
  preset: ThanksPreset | null
}) {
  return (
    <div id="private-thanks">
      <Panel className="demo-detail-panel">
        <h2>
          <HeartIcon size={21} aria-hidden /> Thank your finder
        </h2>
        {preset ? (
          <p role="status">You sent: “{thanksPresets[preset]}”</p>
        ) : (
          <>
            <p className="demo-helper">
              Your return is verified. Send one private note without sharing
              your name, contact details, or claim.
            </p>
            <form action={sendThanks.bind(null, claim)} className="demo-form">
              <Field id="thanks-preset" label="Choose your note">
                <ChoiceField
                  id="thanks-preset"
                  name="preset"
                  defaultValue="grateful"
                  options={Object.entries(thanksPresets).map(
                    ([value, label]) => ({ value, label })
                  )}
                />
              </Field>
              <div className="demo-form-actions">
                <Action type="submit" variant="secondary">
                  Send private thank-you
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
  { value: "", label: "Not set" },
  ...Array.from({ length: 24 }, (_, n) => ({
    value: String(n),
    label: String(n).padStart(2, "0") + ":00",
  })),
]
export function CommunityPanels({
  data,
  notice,
}: {
  data: CommunityInbox
  notice?: string | string[]
}) {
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
        <Panel className="demo-detail-panel">
          <h2>
            <HeartIcon size={21} aria-hidden /> Private thank-yous
          </h2>
          <p className="demo-helper">
            From people who got their belongings back. Only you see these notes.
          </p>
          <ul>
            {(Object.keys(thanksPresets) as ThanksPreset[]).map((preset) => {
              const count = thanks.filter((t) => t.preset === preset).length
              return count ? (
                <li key={preset}>
                  “{thanksPresets[preset]}”
                  {count > 1 && (
                    <span aria-label={count + " notes"}> ×{count}</span>
                  )}
                </li>
              ) : null
            })}
          </ul>
          {thanks.length === 20 && <small>Showing your latest 20 notes.</small>}
        </Panel>
      )}
      <div id="campus-watch">
        <Panel className="demo-detail-panel">
          <h2>
            <BellIcon size={21} aria-hidden /> Campus watchlist
          </h2>
          <p className="demo-helper">
            {watch
              ? "On. New public campus listings that match either topic appear here once, not as push notifications."
              : "Off. Choose a category or zone to hear about new public listings in this inbox."}
          </p>
          {watch && from && to && (
            <p className="demo-helper">
              Quiet hours: {from.padStart(2, "0")}:00 to {to.padStart(2, "0")}
              :00 (campus time). Suggestions are hidden during this window.
            </p>
          )}
          {notice === "saved" && (
            <p className="demo-form-success" role="status">
              Your watchlist was saved.
            </p>
          )}
          {notice === "off" && (
            <p className="demo-form-success" role="status">
              Watchlist off. Your preferences and dismissal history were
              cleared.
            </p>
          )}
          {notice === "invalid" && (
            <p className="demo-form-error" role="alert">
              Use an available topic and set both quiet hours to different
              times, or leave both unset.
            </p>
          )}
          {watch &&
            (suggestions.length ? (
              <ul className="demo-list">
                {suggestions.map((item) => (
                  <li className="demo-row" key={item.id}>
                    <Link
                      className="demo-row-text"
                      href={"/workspace/search/" + item.id}
                    >
                      {item.title}
                    </Link>
                    <form action={dismissWatch.bind(null, item.id)}>
                      <Action
                        type="submit"
                        variant="plain"
                        aria-label={"Dismiss " + item.title}
                      >
                        Dismiss
                      </Action>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No new watchlist suggestions right now.</p>
            ))}
          <details open={notice === "invalid" || undefined}>
            <summary>
              {watch ? "Change watchlist" : "Set up a watchlist"}
            </summary>
            <form
              key={[category, zone, from, to].join(":")}
              action={saveWatch}
              className="demo-form"
            >
              <p className="demo-helper">
                Changing topics starts a fresh watch. Add quiet hours if you’d
                like a break. All times use Asia/Colombo.
              </p>
              <div className="demo-form-grid">
                <Field label="Watch category" id="watch-category">
                  <ChoiceField
                    id="watch-category"
                    name="category"
                    defaultValue={category}
                    options={[
                      { value: "", label: "No category" },
                      ...categories,
                    ]}
                  />
                </Field>
                <Field label="Watch zone" id="watch-zone">
                  <ChoiceField
                    id="watch-zone"
                    name="zone"
                    defaultValue={zone}
                    options={[{ value: "", label: "No zone" }, ...zones]}
                  />
                </Field>
                <Field label="Quiet hours start" id="watch-from">
                  <ChoiceField
                    id="watch-from"
                    name="quietFrom"
                    defaultValue={from}
                    options={hours}
                  />
                </Field>
                <Field label="Quiet hours end" id="watch-to">
                  <ChoiceField
                    id="watch-to"
                    name="quietTo"
                    defaultValue={to}
                    options={hours}
                  />
                </Field>
              </div>
              <div className="demo-form-actions">
                <Action type="submit" variant="secondary">
                  Save watchlist
                </Action>
              </div>
            </form>
          </details>
          {watch && (
            <form action={stopWatch}>
              <Action type="submit" variant="plain">
                Turn off watchlist
              </Action>
            </form>
          )}
        </Panel>
      </div>
    </>
  )
}
