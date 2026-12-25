import { titled } from "@/lib/i18n/server"
import { AuditScreen, auditPath } from "@/components/workspace/staff"
import { selectedPage, workflowHref } from "@/components/workspace/workflow-list"
import { requireViewer } from "@/lib/auth/viewer"
import { isReportId } from "@/lib/reports/validation"
import { AUDIT_SUBJECTS, listAuditEvents, listAuditPeople } from "@/lib/staff/repository"

export const generateMetadata = titled("nav.auditTrail")

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Partial<Record<"page" | "type" | "person", string | string[]>>>
}) {
  const query = await searchParams
  const page = selectedPage(query.page)
  const filter = {
    subject: AUDIT_SUBJECTS.find((subject) => subject === query.type),
    person: isReportId(query.person) ? query.person : undefined,
  }
  const path = auditPath(filter)
  const viewer = await requireViewer(workflowHref(path, null, page), "Administrator")
  const [{ events, hasMore }, people] = await Promise.all([
    listAuditEvents(viewer.id, page, undefined, filter),
    listAuditPeople(viewer.id),
  ])
  return <AuditScreen events={events} people={people} filter={filter} path={path} page={page} hasMore={hasMore} />
}
