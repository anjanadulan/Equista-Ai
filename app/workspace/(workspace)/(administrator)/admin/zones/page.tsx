import { titled } from "@/lib/i18n/server"
import { randomUUID } from "node:crypto"
import { TaxonomyScreen } from "@/components/workspace/staff"
import { getCampusZones, listZoneLinks } from "@/components/workspace/campus-map-data"
import { requireViewer } from "@/lib/auth/viewer"
import { ZoneMapEditor } from "./map-editor"

export const generateMetadata = titled("nav.campusZones")

export default async function Page() {
  await requireViewer("/workspace/admin/zones", "Administrator")
  const [zones, links] = await Promise.all([getCampusZones(), listZoneLinks()])
  return (
    <TaxonomyScreen taxonomy="zones" items={zones} newId={randomUUID()}>
      <ZoneMapEditor zones={zones} links={links} />
    </TaxonomyScreen>
  )
}
