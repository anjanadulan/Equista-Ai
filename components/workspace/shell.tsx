"use client"

import { useTranslator } from "@/lib/i18n/client"
import type { MessageKey } from "@/lib/i18n/messages"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ArchiveIcon,
  ArrowsClockwiseIcon,
  BellIcon,
  BookOpenIcon,
  ChartBarIcon,
  ClipboardTextIcon,
  CompassIcon,
  DeskIcon,
  GiftIcon,
  HouseSimpleIcon,
  IdentificationCardIcon,
  ListIcon,
  MapPinIcon,
  ShieldCheckIcon,
  SparkleIcon,
  SquaresFourIcon,
  MagnifyingGlassIcon,
  StackIcon,
  TagIcon,
  TrophyIcon,
  UserListIcon,
  UserCircleIcon,
  XIcon,
} from "@phosphor-icons/react"
import { useRef, useState, ViewTransition, type ReactNode } from "react"
import { SignOutButton } from "@/components/auth/sign-out-button"
import { ThemeToggle } from "@/components/theme-provider"
import { Elevated } from "@/components/ui/elevated"
import { FluidHover } from "@/components/ui/fluid-hover"
import { useMotionDisabled } from "@/components/ui/motion-provider"
import styles from "@/components/ui/workspace-controls.module.css"
import type { Account } from "@/lib/workspace/model"
import { Dialog } from "@base-ui/react/dialog"
import { Feedback } from "./ui"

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
    { label: "nav.desk" as const, href: "/workspace/desk", icon: DeskIcon },
    { label: "nav.moderation" as const, href: "/workspace/moderation", icon: ShieldCheckIcon },
  ],
  Administrator: [
    dashboard,
    { label: "nav.staffRoles" as const, href: "/workspace/admin/staff", icon: UserListIcon },
    { label: "rewardAdmin.title" as const, href: "/workspace/admin/rewards", icon: TrophyIcon },
    { label: "nav.categories" as const, href: "/workspace/admin/categories", icon: SquaresFourIcon },
    { label: "nav.campusZones" as const, href: "/workspace/admin/zones", icon: MapPinIcon },
    { label: "nav.deskStorage" as const, href: "/workspace/desk/locations", icon: ArchiveIcon },
    { label: "nav.matchingJobs" as const, href: "/workspace/admin/matching", icon: ArrowsClockwiseIcon },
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
      <span className="eq-brand-word">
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
    const active =
      pathname === href ||
      pathname.startsWith(href + "/") ||
      (href === dashboard.href && pathname === "/workspace")
    return (
      <Link
        key={href}
        href={href}
        onClick={close}
        className="eq-nav-link"
        aria-label={t(label)}
        aria-current={active ? "page" : undefined}
      >
        <Icon size={20} weight={active ? "fill" : "regular"} aria-hidden />
        <span className="eq-nav-label" aria-hidden>{t(label)}</span>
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
  const { t, number } = useTranslator()
  const pathname = usePathname()
  const motionDisabled = useMotionDisabled()
  const links = navigation[account.role]
  const initials = account.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((name) => name.at(0))
    .join("")

  return (
    <div className="eq-workspace-canvas">
      <div className="eq-workspace">
        <a href="#eq-main" className="eq-skip">
          {t("nav.skipToContent")}
        </a>
        <aside className="eq-sidebar" data-long={links.length > 4 || undefined}>
          <Brand />
          <FluidHover as="nav" selector=".eq-nav-link" aria-label={t("nav.workspaceNavigation")}>
            <NavLinks links={links} />
            {account.role !== "Reporter" && (
              <span className="eq-nav-section">{t("nav.myItems")}</span>
            )}
            <NavLinks links={personalLinks} />
          </FluidHover>
          <div className="eq-sidebar-bottom">
            <SignOutButton iconOnly />
          </div>
        </aside>
        <div className="eq-workspace-content">
          <header className="eq-topbar">
            <div className="eq-mobile-top">
              <MobileNavigation links={links} showSection={account.role !== "Reporter"} />
              <Brand />
            </div>
            <form action="/workspace/search" role="search" className="eq-workspace-search">
              <button type="submit" aria-label={t("search.search")}>
                <MagnifyingGlassIcon size={22} aria-hidden />
              </button>
              <input
                type="search"
                name="q"
                maxLength={120}
                aria-label={t("nav.searchItems")}
                placeholder={t("nav.searchItems")}
              />
            </form>
            <div className="eq-topbar-actions">
              <div className="eq-workspace-language">{languageSwitcher}</div>
              <ThemeToggle />
              <Link
                className="eq-icon-link"
                href="/workspace/inbox"
                prefetch={false}
                aria-label={unread ? t("nav.inboxUnread", { count: unread }) : t("nav.inbox")}
              >
                <BellIcon size={20} weight="duotone" aria-hidden />
                {unread > 0 && (
                  <span className="eq-inbox-count" aria-hidden>
                    {unread > 99 ? number(99) + "+" : number(unread)}
                  </span>
                )}
              </Link>
              <Link
                href="/account"
                className="eq-avatar eq-topbar-avatar"
                aria-label={t("nav.myAccount")}
                title={account.name}
              >
                {initials}
              </Link>
            </div>
          </header>
          <main className="eq-main" id="eq-main" tabIndex={-1}>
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
