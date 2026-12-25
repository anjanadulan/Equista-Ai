import { getDeskState, listDeskLocations } from "@/lib/desk/repository"
import { getTranslator } from "@/lib/i18n/server"
import { DeskReceiveForm } from "./desk-receive-form"
import { ActionLink, Callout } from "./ui"

/** For custodians, on the public page of a found item: take it in, or see where it is kept. */
export async function DeskReceive({ actor, id }: { actor: string; id: string }) {
  const [{ t }, state] = await Promise.all([getTranslator(), getDeskState(actor, id)])
  if (state?.deskPlace)
    return (
      <Callout tone="success" title={t("receiving.atDesk")}
        action={<ActionLink variant="secondary" href={"/workspace/desk/items/" + id}>{t("receiving.open")}</ActionLink>}>
        {t("receiving.keptIn", { place: state.deskPlace })}
      </Callout>
    )
  if (!state?.receivable) return null
  return <DeskReceiveForm id={id} detail={t("receiving.detailAny")} locations={await listDeskLocations(actor)} />
}
