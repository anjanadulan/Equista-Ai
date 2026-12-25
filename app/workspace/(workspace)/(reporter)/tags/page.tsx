import {
  BellRingingIcon,
  CaretDownIcon,
  PrinterIcon,
  QrCodeIcon,
  ScanIcon,
  TagIcon,
} from "@phosphor-icons/react/dist/ssr"
import { StepExplainer } from "@/components/workspace/dashboard-layout"
import { ManageTagForm, NewTagForm } from "@/components/workspace/tags-forms"
import { ActionLink, PageHeading, Tag } from "@/components/workspace/ui"
import work from "@/components/workspace/work.module.css"
import { requireViewer } from "@/lib/auth/viewer"
import { getTranslator, titled } from "@/lib/i18n/server"
import { getReportTaxonomy } from "@/lib/reports/repository"
import { listOwnedTags, tagsPath } from "@/lib/tags/repository"
import { saveTag } from "./actions"

export const generateMetadata = titled("nav.myTags")

export default async function TagsPage() {
  const { t } = await getTranslator()
  const viewer = await requireViewer(tagsPath)
  const [tags, { categories }] = await Promise.all([listOwnedTags(viewer.id), getReportTaxonomy()])
  const found = tags.find((tag) => tag.wasFound && tag.listingId)
  return (
    <div className={work.page}>
      <PageHeading title={t("tags.myTags")} detail={t("forms.tagDescription")} />
      {found && (
        <section className={`${work.next} eq-pastel-mint`}>
          <span className={work.icon} aria-hidden><BellRingingIcon size={36} weight="duotone" /></span>
          <div>
            <h2>{t("tags.foundTitle", { name: found.label })}</h2>
            <p>{t("tags.foundDetail")}</p>
          </div>
          <div className={work.actions}>
            <ActionLink href={"/workspace/search/" + found.listingId}>{t("tags.viewFoundListing")}</ActionLink>
          </div>
        </section>
      )}
      <StepExplainer title={t("tags.howTitle")} steps={[
        { title: t("tags.how1"), detail: t("tags.how1Detail"), icon: <TagIcon size={26} weight="duotone" />, tone: "lavender" },
        { title: t("tags.how2"), detail: t("tags.how2Detail"), icon: <PrinterIcon size={26} weight="duotone" />, tone: "pink" },
        { title: t("tags.how3"), detail: t("tags.how3Detail"), icon: <ScanIcon size={26} weight="duotone" />, tone: "mint" },
      ]} />
      <div className={work.split}>
        <div>
          <section id="register-tag" tabIndex={-1} className={work.card} aria-labelledby="register-tag-title">
            <header className={work.head}>
              <div><h2 id="register-tag-title">{t("tags.registerABelonging")}</h2></div>
            </header>
            <NewTagForm action={saveTag} categories={categories.filter((category) => category.active)} />
          </section>
        </div>
        <section aria-labelledby="own-tags" className="pt-6 min-[1160px]:pt-0">
          <h2 id="own-tags" className={work.title}>{t("tags.yourTags", { count: tags.length })}</h2>
          {tags.length === 0 && <p className={work.note}>{t("tags.noneYet")}</p>}
          <ul className={work.rows}>
            {tags.map((tag) => (
              <li key={tag.id} className={work.row}>
                <span className={work.icon} aria-hidden><QrCodeIcon size={24} weight="duotone" /></span>
                <div className={work.rowCopy}>
                  <strong>{tag.label}</strong>
                  <small>{tag.categoryName}</small>
                  {tag.note && <small>{tag.note}</small>}
                </div>
                <span className="col-start-3 row-start-1"><Tag tone={tag.active ? "mint" : "lavender"}>{t(tag.active ? "tags.active" : "tags.inactive")}</Tag></span>
                {tag.active && (
                  <div className={`${work.actions} col-start-2 col-end-4`}>
                    <ActionLink variant="secondary" href={`${tagsPath}/${tag.id}/print`}>
                      <PrinterIcon size={18} aria-hidden />{t("tags.printTag")}
                    </ActionLink>
                    <details className={work.more}>
                      <summary>{t("tags.more")}<CaretDownIcon className={work.caret} size={16} aria-hidden /></summary>
                      <ManageTagForm action={saveTag} id={tag.id} />
                    </details>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
