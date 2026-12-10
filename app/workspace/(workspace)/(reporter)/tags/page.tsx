import { getTranslator } from "@/lib/i18n/server"
import { ManageTagForm, NewTagForm } from "@/components/workspace/tags-forms"
import { ActionLink, FormHeader, PageHeading, Panel, Status } from "@/components/workspace/ui"
import { requireViewer } from "@/lib/auth/viewer"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { listOwnedTags, tagsPath } from "@/lib/tags/repository"
import { saveTag } from "./actions"

export default async function TagsPage() {
  const { t } = await getTranslator()
  const viewer = await requireViewer(tagsPath)
  const [tags, { categories }] = await Promise.all([listOwnedTags(viewer.id), getReportTaxonomy()])
  return (
    <>
      <PageHeading title={t("tags.myTags")} />
      <Panel className="eq-form-panel">
        <FormHeader title={t("tags.registerABelonging")} description={t("forms.tagDescription")} />
        <NewTagForm action={saveTag} categories={categories.filter((category) => category.active)} />
      </Panel>
      {tags.map((tag) => (
        <Panel key={tag.id} className="eq-detail-panel">
          <h2>{tag.label}</h2>
          <p>{tag.categoryName} <Status>{tag.active ? t("tags.active") : t("tags.inactive")}</Status></p>
          {tag.note && <p className="eq-private-text">{tag.note}</p>}
          {tag.wasFound && <p>{t("tags.yourTaggedItemWasReportedFound")}</p>}
          <div className="eq-form-actions">
            {tag.listingId && <ActionLink href={"/workspace/search/" + tag.listingId}>{t("tags.viewFoundListing")}</ActionLink>}
            {tag.active && <ActionLink variant="secondary" href={`${tagsPath}/${tag.id}/print`}>{t("tags.printTag")}</ActionLink>}
          </div>
          {tag.active && <ManageTagForm action={saveTag} id={tag.id} />}
        </Panel>
      ))}
    </>
  )
}
