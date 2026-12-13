import { getTranslator } from "@/lib/i18n/server"
import type { Metadata } from "next"
import type { ReactNode } from "react"
import "./workspace.css"

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator()
  return {
    title: { absolute: t("nav.equistaaiCampusLostFound"), template: "%s · EquistaAI" },
    description: t("nav.equistaaiCampusAccountsAndTheLostAnd"),
  }
}

export default function WorkspaceThemeLayout({ children }: { children: ReactNode }) {
  return <div className="eq-theme">{children}</div>
}
