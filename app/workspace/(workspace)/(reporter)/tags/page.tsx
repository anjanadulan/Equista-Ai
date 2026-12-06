import { ManageTagForm, NewTagForm } from "@/components/workspace/tags-forms"
import { ActionLink, PageHeading, Panel, Status } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { listOwnedTags, tagsPath } from "@/lib/tags/repository"
import { saveTag } from "./actions"

export default async function TagsPage() {
  const viewer = await requireViewer(tagsPath)
  const [tags, { categories }] = await Promise.all([listOwnedTags(viewer.id), getReportTaxonomy()])
  return (
    <>
      <PageHeading title="My tags" />
      <Panel className="eq-detail-panel">
        <h2>Register a belonging</h2>
        <NewTagForm action={saveTag} categories={categories.filter((category) => category.active)} />
      </Panel>
      {tags.map((tag) => (
        <Panel key={tag.id} className="eq-detail-panel">
          <h2>{tag.label}</h2>
          <p>{tag.categoryName} <Status>{tag.active ? "Active" : "Inactive"}</Status></p>
          {tag.note && <p className="eq-private-text">{tag.note}</p>}
          {tag.wasFound && <p>Your tagged item was reported found</p>}
          <div className="eq-form-actions">
            {tag.listingId && <ActionLink href={"/workspace/search/" + tag.listingId}>View found listing</ActionLink>}
            {tag.active && <ActionLink variant="secondary" href={`${tagsPath}/${tag.id}/print`}>Print tag</ActionLink>}
          </div>
          {tag.active && <ManageTagForm action={saveTag} id={tag.id} />}
        </Panel>
      ))}
    </>
  )
}
