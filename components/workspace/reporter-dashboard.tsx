import { getTranslator } from "@/lib/i18n/server"
import Link from "next/link"
import {
  ArrowRightIcon,
  CompassIcon,
  PlusIcon,
  StackIcon,
} from "@phosphor-icons/react/dist/ssr"

import type { SafeListing } from "@/lib/reports/model"
import { ActionLink, Feedback, ItemCard, Mascot, PageHeading } from "./ui"

export async function ReporterDashboard({
  name,
  openCount,
  gallery,
}: {
  name: string
  openCount: number
  gallery: SafeListing[]
}) {
  const { t, number } = await getTranslator()
  return (
    <>
      <PageHeading
        title={t("dash.greeting", { name: name.split(" ")[0] })}
        detail={t("dash.searchCampusReportsAndManageYourLost")}
      />
      <section className="eq-dashboard-top" aria-label={t("dash.workspaceOverview")}>
        <div className="eq-hero tone-yellow">
          <div className="eq-hero-content">
            <div className="eq-hero-label">
              <CompassIcon weight="fill" size={18} aria-hidden /> {" "}{t("dash.campusLostFound")}
            </div>
            <h2>{t("dash.findWhatSMissing")}</h2>
            <p>{t("dash.addALostOrFoundItemTo")}</p>
            <ActionLink href="/workspace/reports/new">
              <PlusIcon size={17} aria-hidden /> {" "}{t("dash.reportAnItem")}
            </ActionLink>
          </div>
          <div className="eq-hero-orbit" aria-hidden />
          <Mascot eager />
        </div>
        <div className="eq-hero-aside tone-pink">
          <span className="eq-tile-icon">
            <StackIcon size={25} weight="duotone" aria-hidden />
          </span>
          <h2>{t("dash.myReports")}</h2>
          <div className="eq-big-count">
            {number(openCount)}
            <small>{t("dash.open")}</small>
          </div>
          <Link className="eq-text-link" href="/workspace/reports">
            {t("dash.viewReports")}{" "} <ArrowRightIcon size={16} aria-hidden />
          </Link>
        </div>
      </section>
      <section>
        <div className="eq-section-title">
          <h2>{t("dash.recentlyFound")}</h2>
          <Link className="eq-text-link" href="/workspace/search?kind=Found">
            {t("dash.exploreAll")}{" "} <ArrowRightIcon size={15} aria-hidden />
          </Link>
        </div>
        {gallery.length > 0 ? (
          <div className="eq-gallery eq-gallery-dashboard">
            {gallery.map((listing) => (
              <ItemCard
                key={listing.id}
                listing={listing}
                href={"/workspace/search/" + listing.id}
              />
            ))}
          </div>
        ) : (
          <Feedback
            title={t("dash.noItemsFoundYet")}
            detail={t("dash.newFoundItemsWillAppearHere")}
          />
        )}
      </section>
    </>
  )
}
