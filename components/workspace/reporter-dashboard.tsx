import Link from "next/link"
import {
  ArrowRightIcon,
  BellRingingIcon,
  CompassIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  PackageIcon,
  PlusIcon,
  StackIcon,
} from "@phosphor-icons/react/dist/ssr"
import { MotionList } from "@/components/ui/motion-list"
import { getTranslator } from "@/lib/i18n/server"
import type { SafeListing } from "@/lib/reports/model"
import { campusWeek, DashboardHero, DashboardLayout, DashboardShortcut } from "./dashboard-layout"
import { ActionLink, Feedback, ItemArt, StatCard, Tag } from "./ui"
import { localizePhotoOnly } from "@/lib/reports/photo-first"

const foundSearch = "/workspace/search?kind=Found"

export async function ReporterDashboard({ name, openCount, gallery }: {
  name: string
  openCount: number
  gallery: SafeListing[]
}) {
  const translator = await getTranslator()
  const { t, date, number } = translator
  gallery = gallery.map((listing) => localizePhotoOnly(listing, t))
  const { days } = campusWeek(new Date())
  const weekStart = days[0].toISOString().slice(0, 10)
  const weekEnd = days[6].toISOString().slice(0, 10)
  const foundThisWeek = gallery.filter(({ eventDate }) => eventDate >= weekStart && eventDate <= weekEnd).length
  const weekCaption = t("dash.foundThisWeek", { count: foundThisWeek, total: gallery.length })
  const zones = new Set(gallery.map(({ zoneId }) => zoneId)).size

  return (
    <DashboardLayout
      translator={translator}
      hero={
        <DashboardHero
          greeting={t("dash.greeting", { name: name.split(" ")[0] })}
          title={t("dash.findWhatSMissing")}
          detail={t("dash.addALostOrFoundItemTo")}
          href="/workspace/reports/new"
          action={<><PlusIcon size={18} aria-hidden />{t("dash.reportAnItem")}</>}
        />
      }
      stats={
        <>
          <StatCard
            label={t("dash.openReports")}
            value={number(openCount)}
            icon={<StackIcon size={23} weight="duotone" />}
            caption={t("dash.myReports")}
            href="/workspace/reports"
          />
          <StatCard
            label={t("dash.recentlyFound")}
            value={number(gallery.length)}
            icon={<PackageIcon size={23} weight="duotone" />}
            caption={gallery.length ? weekCaption : t("dash.recentListings")}
            progress={{ value: foundThisWeek, max: gallery.length, label: weekCaption }}
            tone="orange"
            href={foundSearch}
          />
          <StatCard
            label={t("dash.campusZones")}
            value={number(zones)}
            icon={<MapPinIcon size={23} weight="duotone" />}
            caption={t("dash.inRecentFinds")}
            tone="pink"
          />
        </>
      }
      content={
        <section aria-labelledby="eq-shortcuts-title">
          <h2 id="eq-shortcuts-title" className="eq-dashboard-heading">{t("dash.quickActions")}</h2>
          <div className="eq-dashboard-shortcuts">
            <DashboardShortcut
              title={t("nav.exploreItems")}
              detail={t("search.browseLostAndFoundReportsAcrossCampus")}
              href="/workspace/search"
              tone="lavender"
              icon={<CompassIcon size={65} weight="duotone" />}
            />
            <DashboardShortcut
              title={t("nav.inbox")}
              detail={t("dash.checkForMatches")}
              href="/workspace/inbox"
              tone="mint"
              icon={<BellRingingIcon size={65} weight="duotone" />}
            />
          </div>
        </section>
      }
      recent={
        <section aria-labelledby="eq-recent-title">
          <h2 id="eq-recent-title" className="eq-dashboard-heading">{t("dash.recentlyFound")}</h2>
          <div className="eq-dashboard-recent">
            {gallery.length ? (
              <MotionList role="list" className="eq-dashboard-recent-list">
                {gallery.map((listing) => (
                  <Link className="eq-dashboard-listing" key={listing.id} href={"/workspace/search/" + listing.id}>
                    <div className="eq-dashboard-thumbnail"><ItemArt listing={listing} /></div>
                    <div className="eq-dashboard-listing-copy">
                      <Tag tone="mint">{listing.categoryName}</Tag>
                      <h3>{listing.title}</h3>
                      <p>
                        <MapPinIcon size={13} aria-hidden />{listing.zoneName}
                      </p>
                      <time dateTime={listing.eventDate}>
                        {date(listing.eventDate, { month: "short", day: "numeric", timeZone: "UTC" })}
                      </time>
                    </div>
                    <ArrowRightIcon className="eq-dashboard-listing-arrow" size={16} aria-hidden />
                  </Link>
                ))}
              </MotionList>
            ) : (
              <Feedback title={t("dash.noItemsFoundYet")} detail={t("dash.newFoundItemsWillAppearHere")} />
            )}
            <ActionLink href={foundSearch}><MagnifyingGlassIcon size={16} aria-hidden />{t("dash.exploreAll")}</ActionLink>
          </div>
        </section>
      }
    />
  )
}
