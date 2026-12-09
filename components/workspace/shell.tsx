"use client"

import { useTranslator } from "@/lib/i18n/client"
import { displayValue } from "@/lib/i18n/labels"
import type { MessageKey } from "@/lib/i18n/messages"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  BellIcon,
  BookOpenIcon,
  ChartBarIcon,
  ClipboardTextIcon,
  CompassIcon,
  GiftIcon,
  HouseSimpleIcon,
  IdentificationCardIcon,
  ListIcon,
  MapPinIcon,
  ShieldCheckIcon,
  SparkleIcon,
  SquaresFourIcon,
  StackIcon,
  TagIcon,
  UserListIcon,
  UserCircleIcon,
  XIcon,
} from "@phosphor-icons/react"
import { useRef, useState, ViewTransition, type ReactNode } from "react"
import { SignOutButton } from "@/components/auth/sign-out-button"
import { Elevated } from "@/components/ui/elevated"
import { FluidHover } from "@/components/ui/fluid-hover"
import { useMotionDisabled } from "@/components/ui/motion-provider"
import styles from "@/components/ui/workspace-controls.module.css"
import type { Account } from "@/lib/workspace/model"
import { Dialog } from "@base-ui/react/dialog"
import { Feedback, Mascot } from "./ui"

const dashboard = {
  label: "nav.dashboard" as const,
  href: "/workspace/dashboard",
  icon: HouseSimpleIcon,
}

const explore = {
  label: "nav.exploreItems" as const,
  href: "/workspace/search",
  icon: CompassIcon,
}

const inboxLink = { label: "nav.inbox" as const, href: "/workspace/inbox", icon: BellIcon }

const personalLinks = [
  explore,
  { label: "nav.myReports" as const, href: "/workspace/reports", icon: StackIcon },
  { label: "nav.myTags" as const, href: "/workspace/tags", icon: TagIcon },
  { label: "nav.myClaims" as const, href: "/workspace/claims", icon: IdentificationCardIcon },
  inboxLink,
  { label: "nav.rewards" as const, href: "/workspace/rewards", icon: GiftIcon },
]

const navigation = {
  Reporter: [dashboard],
  Custodian: [
    dashboard,
    { label: "nav.reviewQueue" as const, href: "/workspace/review", icon: ClipboardTextIcon },
    { label: "nav.desk" as const, href: "/workspace/desk", icon: StackIcon },
    { label: "nav.moderation" as const, href: "/workspace/moderation", icon: ShieldCheckIcon },
  ],
  Administrator: [
    dashboard,
    { label: "nav.staffRoles" as const, href: "/workspace/admin/staff", icon: UserListIcon },
    { label: "nav.categories" as const, href: "/workspace/admin/categories", icon: TagIcon },
    { label: "nav.campusZones" as const, href: "/workspace/admin/zones", icon: MapPinIcon },
    { label: "nav.deskStorage" as const, href: "/workspace/desk/locations", icon: StackIcon },
    { label: "nav.matchingJobs" as const, href: "/workspace/admin/matching", icon: StackIcon },
    { label: "nav.auditTrail" as const, href: "/workspace/admin/audit", icon: BookOpenIcon },
    { label: "nav.analytics" as const, href: "/workspace/admin/analytics", icon: ChartBarIcon },
  ],
}

export function Brand() {
  const { t } = useTranslator()
  return (
    <Link href="/workspace" className="eq-brand" aria-label={t("nav.equistaaiWorkspace")}>
      <span className="eq-brand-mark">
        <SparkleIcon size={21} weight="fill" aria-hidden />
      </span>
      <span>
        equista<span className="eq-brand-ai">ai</span>
      </span>
    </Link>
  )
}

function NavLinks({
  links,
  close,
}: {
  links: { label: MessageKey; href: string; icon: typeof HouseSimpleIcon }[]
  close?: () => void
}) {
  const { t } = useTranslator()
  const pathname = usePathname()
  return links.map(({ label, href, icon: Icon }) => {
    const active = pathname === href || pathname.startsWith(href + "/")
    return (
      <Link
        key={href}
        href={href}
        onClick={close}
        className="eq-nav-link"
        aria-current={active ? "page" : undefined}
      >
        <Icon size={20} weight={active ? "fill" : "regular"} aria-hidden />
        {t(label)}
      </Link>
    )
  })
}

/** Overlay sheet for small screens: it floats over the page and never pushes it down. */
function MobileNavigation({
  links,
  showSection,
}: {
  links: { label: MessageKey; href: string; icon: typeof HouseSimpleIcon }[]
  showSection: boolean
}) {
  const { t } = useTranslator()
  const [open, setOpen] = useState(false)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const anchor = useRef<HTMLButtonElement>(null)
  const close = () => setOpen(false)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setHost(anchor.current?.closest<HTMLElement>(".eq-theme") ?? null)
      }}
    >
      <Dialog.Trigger
        ref={anchor}
        className="eq-action eq-action-plain"
        aria-label={t("nav.openNavigation")}
      >
        <ListIcon size={23} aria-hidden />
      </Dialog.Trigger>
      <Dialog.Portal container={host}>
        <Dialog.Backdrop className={styles.backdrop} data-sheet />
        <Elevated offset={4} render={<Dialog.Popup className={styles.sheet} />}>
          <div className={styles.sheetHead}>
            <Dialog.Title className={styles.title}>{t("nav.workspaceNavigation")}</Dialog.Title>
            <Dialog.Close className="eq-action eq-action-plain" aria-label={t("nav.closeNavigation")}>
              <XIcon size={20} aria-hidden />
            </Dialog.Close>
          </div>
          <nav id="eq-mobile-nav" className="eq-mobile-nav" aria-label={t("nav.workspaceNavigation")}>
            <NavLinks links={links} close={close} />
            {showSection && <span className="eq-nav-section">{t("nav.myItems")}</span>}
            <NavLinks links={personalLinks} close={close} />
            <Link href="/account" className="eq-nav-link" onClick={close}>
              <UserCircleIcon size={20} aria-hidden />
              {t("nav.myAccount")}
            </Link>
            <SignOutButton />
          </nav>
        </Elevated>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function WorkspaceShell({
  account,
  children,
  unread,
  languageSwitcher,
}: {
  account: Pick<Account, "name" | "role">
  children: ReactNode
  unread: number
  languageSwitcher: ReactNode
}) {
  const translator = useTranslator()
  const { t, number } = translator
  const pathname = usePathname()
  const motionDisabled = useMotionDisabled()
  const links = navigation[account.role]
  const current = [...links, ...personalLinks].find(
    ({ href }) => pathname === href || pathname.startsWith(href + "/")
  )
  const initials = account.name
    .split(/\s+/)
    .slice(0, 2)
    .map((name) => name.at(0))
    .join("")

  return (
    <div className="eq-workspace">
      <a href="#eq-main" className="eq-skip">
        {t("nav.skipToContent")}
      </a>
      <aside className="eq-sidebar">
        <Brand />
        <FluidHover as="nav" selector=".eq-nav-link" aria-label={t("nav.workspaceNavigation")}>
          <NavLinks links={links} />
          {account.role !== "Reporter" && (
            <span className="eq-nav-section">{t("nav.myItems")}</span>
          )}
          <NavLinks links={personalLinks} />
        </FluidHover>
        <div className="eq-sidebar-bottom">
          <div className="eq-sidebar-pip">
            <Mascot />
            <span>{t("nav.pipSCampusDesk")}</span>
          </div>
          <Link href="/account" className="eq-sidebar-profile" title={t("nav.myAccount")}>
            <span className="eq-avatar" aria-hidden>
              {initials}
            </span>
            <span>
              <strong>{account.name}</strong>
              <small>{displayValue(translator, account.role)}</small>
            </span>
          </Link>
          <SignOutButton />
        </div>
      </aside>
      <div className="eq-workspace-content">
        <header className="eq-topbar">
          <div className="eq-topbar-left">
            <div className="eq-crumb">
              <SquaresFourIcon weight="duotone" size={20} aria-hidden />{" "}
              <span>{t("nav.campusDesk")}</span>
              <span aria-hidden>/</span>
              <strong>{current ? t(current.label) : displayValue(translator, account.role)}</strong>
            </div>
            <div className="eq-mobile-top">
              <MobileNavigation links={links} showSection={account.role !== "Reporter"} />
              <Brand />
            </div>
          </div>
          <div className="eq-topbar-actions">
            <Link
              className="eq-icon-link"
              href="/workspace/inbox"
              prefetch={false}
              aria-label={unread ? t("nav.inboxUnread", { count: unread }) : t("nav.inbox")}
            >
              <BellIcon size={20} aria-hidden />
              {unread > 0 && (
                <span
                  aria-hidden
                  className="eq-status tone-pink"
                  style={{
                    position: "absolute",
                    top: -5,
                    right: -6,
                    padding: "2px 4px",
                    minHeight: 17,
                  }}
                >
                  {unread > 99 ? number(99) + "+" : number(unread)}
                </span>
              )}
            </Link>
            <span className="eq-avatar eq-topbar-avatar" aria-hidden>
              {initials}
            </span>
          </div>
        </header>
        <main className="eq-main" id="eq-main" tabIndex={-1}>
          <div className="eq-workspace-language">{languageSwitcher}</div>
          <ViewTransition
            key={pathname}
            name="workspace-content"
            default="none"
            share={motionDisabled ? "none" : "eq-workspace-page"}
            enter={motionDisabled ? "none" : "eq-workspace-page"}
            exit={motionDisabled ? "none" : "eq-workspace-page"}
          >
            <div className="eq-page-content">{children}</div>
          </ViewTransition>
        </main>
      </div>
    </div>
  )
}

export function MissingPage() {
  const { t } = useTranslator()
  return (
    <Feedback
      tone="error"
      title={t("nav.pageUnavailable")}
      detail={t("nav.checkTheLinkOrReturnToYour")}
      href="/workspace/dashboard"
      linkLabel={t("nav.backToDashboard")}
    />
  )
}
