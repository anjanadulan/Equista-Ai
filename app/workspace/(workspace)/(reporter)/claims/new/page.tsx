import { randomUUID } from "node:crypto"
import Link from "next/link"
import { NewClaimForm } from "@/components/workspace/claim-forms"
import { Feedback, ItemDetails, PageHeading } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { getClaimEntry } from "@/lib/claims/repository"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    item?: string | string[]
    report?: string | string[]
    candidate?: string | string[]
  }>
}) {
  const { item, report, candidate } = await searchParams
  const query = new URLSearchParams()
  if (typeof item === "string") query.set("item", item)
  if (typeof report === "string") query.set("report", report)
  if (typeof candidate === "string") query.set("candidate", candidate)
  const viewer = await requireViewer(
    "/workspace/claims/new" + (query.size ? "?" + query : ""),
    "Reporter"
  )
  const source = {
    foundId: typeof item === "string" ? item : "",
    sourceId: typeof report === "string" ? report : null,
    candidateId: typeof candidate === "string" ? candidate : null,
  }
  const malformed =
    Array.isArray(report) ||
    Array.isArray(candidate) ||
    Boolean(source.sourceId) !== Boolean(source.candidateId)
  const entry = malformed ? null : await getClaimEntry(viewer.id, source)
  if (!entry)
    return (
      <Feedback
        tone="error"
        title="Item unavailable for claims"
        detail="Open an eligible found item or a current suggestion."
        href="/workspace/search?kind=Found"
        linkLabel="Explore found items"
      />
    )
  return (
    <>
      <Link href="/workspace/claims" className="demo-back">
        My claims
      </Link>
      <PageHeading
        title="Start an ownership claim"
        detail="Give the custodian a detail only the owner is likely to know."
      />
      <ItemDetails listing={entry.found} />
      <NewClaimForm
        key={source.foundId + (source.candidateId ?? "")}
        id={randomUUID()}
        source={source}
        lostReports={entry.lostReports}
      />
    </>
  )
}
