import Link from "next/link"
import {
  ArrowRightIcon,
  CompassIcon,
  PlusIcon,
  StackIcon,
} from "@phosphor-icons/react/dist/ssr"

import type { SafeListing } from "@/lib/reports/model"
import { ActionLink, Feedback, ItemCard, Mascot, PageHeading } from "./ui"

export function ReporterDashboard({
  name,
  openCount,
  gallery,
}: {
  name: string
  openCount: number
  gallery: SafeListing[]
}) {
  return (
    <>
      <PageHeading
        title={"Good to see you, " + name.split(" ")[0] + "."}
        detail="Search campus reports and manage your lost and found items."
      />
      <section className="demo-dashboard-top" aria-label="Workspace overview">
        <div className="demo-hero tone-yellow">
          <div className="demo-hero-content">
            <div className="demo-hero-label">
              <CompassIcon weight="fill" size={18} aria-hidden /> Campus lost
              &amp; found
            </div>
            <h2>Find what’s missing.</h2>
            <p>Add a lost or found item to the campus collection.</p>
            <ActionLink href="/workspace/reports/new">
              <PlusIcon size={17} aria-hidden /> Report an item
            </ActionLink>
          </div>
          <div className="demo-hero-orbit" aria-hidden />
          <Mascot eager />
        </div>
        <div className="demo-hero-aside tone-pink">
          <span className="demo-tile-icon">
            <StackIcon size={25} weight="duotone" aria-hidden />
          </span>
          <h2>My reports</h2>
          <div className="demo-big-count">
            {openCount}
            <small>open</small>
          </div>
          <Link className="demo-text-link" href="/workspace/reports">
            View reports <ArrowRightIcon size={16} aria-hidden />
          </Link>
        </div>
      </section>
      <section>
        <div className="demo-section-title">
          <h2>Recently found</h2>
          <Link className="demo-text-link" href="/workspace/search?kind=Found">
            Explore all <ArrowRightIcon size={15} aria-hidden />
          </Link>
        </div>
        {gallery.length > 0 ? (
          <div className="demo-gallery demo-gallery-dashboard">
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
            title="No items found yet"
            detail="New found items will appear here."
          />
        )}
      </section>
    </>
  )
}
