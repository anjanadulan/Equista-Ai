import { getTranslator, titled } from "@/lib/i18n/server"
import { ManageTagForm, NewTagForm } from "@/components/workspace/tags-forms"
import { ActionLink, FormHeader, PageHeading, Panel, PastelCard, Tag } from "@/components/workspace/ui"
import { BellSimpleIcon, PrinterIcon, TagIcon } from "@phosphor-icons/react/dist/ssr"
import { requireViewer } from "@/lib/auth/viewer"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { listOwnedTags, tagsPath } from "@/lib/tags/repository"
import { saveTag } from "./actions"
import "@/components/workspace/operations.css"

export const generateMetadata = titled("nav.myTags")

export default async function TagsPage() {
  const { t } = await getTranslator()
  const viewer = await requireViewer(tagsPath)
  const [tags, { categories }] = await Promise.all([listOwnedTags(viewer.id), getReportTaxonomy()])
  return (
    <>
      <PageHeading
        title={t("tags.myTags")}
        detail={t("forms.tagDescription")}
        action={tags.length > 0 && (
          <a href="#register-tag" className="eq-action eq-action-primary">{t("tags.registerABelonging")}</a>
        )}
      />
      <div className={tags.length > 0 ? "eq-operations-tags-layout" : undefined}>
        {tags.length > 0 && (
          <div className="eq-operations-list">
            {tags.map((tag) => (
              <Panel key={tag.id} className="eq-operations-card eq-operations-tag">
                <div className="eq-operations-tag-header">
                  <div className="eq-operations-card-main">
                    <PastelCard tone={tag.active ? "pink" : "lavender"} className="eq-operations-icon">
                      <TagIcon size={25} weight="duotone" aria-hidden />
                    </PastelCard>
                    <div className="eq-operations-copy">
                      <div className="eq-tags">
                        <Tag tone={tag.active ? "mint" : "lavender"}>{tag.active ? t("tags.active") : t("tags.inactive")}</Tag>
                      </div>
                      <h2>{tag.label}</h2>
                      <p className="eq-operations-meta"><TagIcon size={15} aria-hidden />{tag.categoryName}</p>
                    </div>
                  </div>
                  {(tag.listingId || tag.active) && (
                    <div className="eq-operations-toolbar">
                      {tag.listingId && <ActionLink href={"/workspace/search/" + tag.listingId}>{t("tags.viewFoundListing")}</ActionLink>}
                      {tag.active && (
                        <ActionLink variant="secondary" href={`${tagsPath}/${tag.id}/print`}>
                          <PrinterIcon size={17} aria-hidden />{t("tags.printTag")}
                        </ActionLink>
                      )}
                    </div>
                  )}
                </div>
                {tag.note && <p className="eq-private-text">{tag.note}</p>}
                {tag.wasFound && <p className="eq-operations-meta"><BellSimpleIcon size={17} aria-hidden />{t("tags.yourTaggedItemWasReportedFound")}</p>}
                {tag.active && (
                  <div className="eq-operations-tag-form"><ManageTagForm action={saveTag} id={tag.id} /></div>
                )}
              </Panel>
            ))}
          </div>
        )}
        <div id="register-tag" className="eq-operations-tags-register" tabIndex={-1}>
          <Panel className="eq-form-panel">
            <FormHeader title={t("tags.registerABelonging")} description={t("forms.tagDescription")} />
            <NewTagForm action={saveTag} categories={categories.filter((category) => category.active)} />
          </Panel>
        </div>
      </div>
    </>
  )
}
