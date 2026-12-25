"use client"

import { useTranslator } from "@/lib/i18n/client"
import type { MessageKey } from "@/lib/i18n/messages"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ArchiveIcon,
  ArrowsClockwiseIcon,
  BellIcon,
  CaretDownIcon,
  ChartBarIcon,
  ClipboardTextIcon,
  ClockCounterClockwiseIcon,
  CompassIcon,
  EyeIcon,
  GiftIcon,
  HandHeartIcon,
  HouseSimpleIcon,
  IdentificationCardIcon,
  ListIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  PackageIcon,
  PlusIcon,
  QrCodeIcon,
  SidebarSimpleIcon,
  SparkleIcon,
  SquaresFourIcon,
  StackIcon,
  TrophyIcon,
  UserCircleIcon,
  UsersThreeIcon,
  XIcon,
} from "@phosphor-icons/react"
import { useId, useRef, useState, ViewTransition, type ReactElement, type ReactNode } from "react"
import { SignOutButton } from "@/components/auth/sign-out-button"
import { ThemeToggle } from "@/components/theme-provider"
import { Elevated } from "@/components/ui/elevated"
import { FluidHover } from "@/components/ui/fluid-hover"
import { useMotionDisabled } from "@/components/ui/motion-provider"
import styles from "@/components/ui/workspace-controls.module.css"
import type { Account, Role } from "@/lib/workspace/model"
import { Dialog } from "@base-ui/react/dialog"
import { Tooltip } from "@base-ui/react/tooltip"
import { EmptyState, ActionLink } from "./ui"

type NavItem = {
  label: MessageKey
  href: string
  icon: typeof HouseSimpleIcon
  /** Which live count to show next to the label. */
  count?: "unread" | "pending" | "listings"
}
type NavGroup = { heading?: MessageKey; items: NavItem[]; collapsible?: boolean }

const home: NavItem = { label: "nav.dashboard", href: "/workspace/dashboard", icon: HouseSimpleIcon }
const browse: NavItem = { label: "nav.exploreItems", href: "/workspace/search", icon: CompassIcon }
const inbox: NavItem = { label: "nav.inbox", href: "/workspace/inbox", icon: BellIcon, count: "unread" }
const myReports: NavItem = { label: "nav.myReports", href: "/workspace/reports", icon: StackIcon }
const claimsToCheck: NavItem = { label: "nav.reviewQueue", href: "/workspace/review", icon: ClipboardTextIcon, count: "pending" }
const deskItems: NavItem = { label: "nav.desk", href: "/workspace/desk", icon: PackageIcon }
const people: NavItem = { label: "nav.staffRoles", href: "/workspace/admin/staff", icon: UsersThreeIcon }
const statistics: NavItem = { label: "nav.analytics", href: "/workspace/admin/analytics", icon: ChartBarIcon }
const activityLog: NavItem = { label: "nav.auditTrail", href: "/workspace/admin/audit", icon: ClockCounterClockwiseIcon }

const everyday: NavGroup = { items: [home, browse, inbox] }
const personal: NavGroup = {
  heading: "nav.myItems",
  items: [
    myReports,
    { label: "nav.myClaims", href: "/workspace/claims", icon: IdentificationCardIcon },
    { label: "nav.myTags", href: "/workspace/tags", icon: QrCodeIcon },
    { label: "nav.rewards", href: "/workspace/rewards", icon: GiftIcon },
  ],
}

/** Staff have a plain link; the two coloured shortcuts are for reporters. */
const staffPersonal: NavGroup = {
  ...personal,
  items: [
    { label: "reports.reportAnItem", href: "/workspace/reports/new", icon: PlusIcon },
    ...personal.items,
  ],
  collapsible: true,
}

const navigation: Record<Role, NavGroup[]> = {
  Reporter: [everyday, personal],
  Custodian: [
    everyday,
    {
      heading: "nav.groupDesk",
      items: [
        claimsToCheck,
        deskItems,
        { label: "nav.moderation", href: "/workspace/moderation", icon: EyeIcon, count: "listings" },
      ],
    },
    staffPersonal,
  ],
  Administrator: [
    everyday,
    {
      heading: "nav.groupPeople",
      items: [
        people,
        { label: "nav.rewardSettings", href: "/workspace/admin/rewards", icon: TrophyIcon },
      ],
    },
    {
      heading: "nav.groupSetup",
      items: [
        { label: "nav.categories", href: "/workspace/admin/categories", icon: SquaresFourIcon },
        { label: "nav.campusZones", href: "/workspace/admin/zones", icon: MapPinIcon },
        { label: "nav.deskStorage", href: "/workspace/desk/locations", icon: ArchiveIcon },
      ],
    },
    {
      heading: "nav.groupRecords",
      items: [
        statistics,
        { label: "nav.matchingJobs", href: "/workspace/admin/matching", icon: ArrowsClockwiseIcon },
        activityLog,
      ],
    },
    staffPersonal,
  ],
}

type Tab = NavItem | "report"

/** Phones and small tablets: the main destinations. Everything else is behind the menu tab. */
const tabs: Record<Role, Tab[]> = {
  Reporter: [
    home,
    { ...browse, label: "nav.tabBrowse" },
    "report",
    { ...myReports, label: "nav.tabReports" },
  ],
  Custodian: [
    home,
    { ...claimsToCheck, label: "nav.tabClaims" },
    { ...deskItems, label: "nav.tabDesk" },
    { ...inbox, label: "nav.tabInbox" },
  ],
  Administrator: [
    home,
    { ...people, label: "nav.tabPeople" },
    statistics,
    { ...activityLog, label: "nav.tabLog" },
  ],
}

const SIDEBAR_COOKIE = "equista_sidebar"

function rememberSidebar(collapsed: boolean) {
  document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? "icons" : "labels"}; path=/; max-age=31536000; samesite=lax`
}

type Counts = { unread: number; pending: number; listings: number }

/** The most specific link that contains this page, so a sub-page never lights up two links. */
function activeHref(role: Role, pathname: string) {
  if (pathname === "/workspace") return home.href
  return navigation[role]
    .flatMap(({ items }) => items.map(({ href }) => href))
    .filter((href) => pathname === href || pathname.startsWith(href + "/"))
    .sort((a, b) => b.length - a.length)[0]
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

function Count({ item, counts }: { item: NavItem; counts: Counts }) {
  const { t, number } = useTranslator()
  const count = item.count ? counts[item.count] : 0
  if (!count) return null
  return (
    <span className="eq-nav-count">
      <span aria-hidden>{count > 99 ? number(99) + "+" : number(count)}</span>
      <span className="eq-sr-only">
        {t(item.count === "unread" ? "nav.unreadCount" : "nav.waitingCount", { count })}
      </span>
    </span>
  )
}

/** Names an icon-only control. Portalled, so the scrolling sidebar cannot cut it off. */
function IconTip({ label, enabled, children }: { label: string; enabled: boolean; children: ReactElement }) {
  if (!enabled) return children
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} delay={150} />
      <Tooltip.Portal>
        <Tooltip.Positioner side="right" sideOffset={10} className="eq-tooltip-positioner">
          <Tooltip.Popup className="eq-tooltip">{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

function NavLinks({ items, active, counts, close, iconsOnly = false }: {
  items: NavItem[]
  active: string | undefined
  counts: Counts
  close?: () => void
  iconsOnly?: boolean
}) {
  const { t } = useTranslator()
  return items.map((item) => {
    const { label, href, icon: Icon } = item
    const current = href === active
    return (
      <IconTip key={href} label={t(label)} enabled={iconsOnly}>
        <Link
          href={href}
          onClick={close}
          className="eq-nav-link"
          aria-current={current ? "page" : undefined}
        >
          <Icon size={21} weight={current ? "fill" : "regular"} aria-hidden />
          <span className="eq-nav-label">{t(label)}</span>
          <Count item={item} counts={counts} />
        </Link>
      </IconTip>
    )
  })
}

/** Staff rarely need their own reports while working, so that group starts closed for them. */
function MoreGroup({ heading, items, active, counts }: {
  heading: string
  items: NavItem[]
  active: string | undefined
  counts: Counts
}) {
  const id = useId()
  const [choice, setChoice] = useState<boolean | null>(null)
  const open = choice ?? items.some(({ href }) => href === active)
  return (
    <>
      <button
        type="button"
        className="eq-nav-section eq-nav-more"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setChoice(!open)}
      >
        {heading}
        <CaretDownIcon size={14} weight="bold" aria-hidden />
      </button>
      <div id={id} className="eq-nav-group" hidden={!open}>
        <NavLinks items={items} active={active} counts={counts} />
      </div>
    </>
  )
}

const reportChoices = [
  { href: "/workspace/reports/new?kind=Lost", label: "nav.lostSomething", icon: MagnifyingGlassIcon, tone: "lavender" },
  { href: "/workspace/reports/new?kind=Found", label: "nav.foundSomething", icon: HandHeartIcon, tone: "mint" },
] as const

function ReportLinks({ close, iconsOnly = false }: { close?: () => void; iconsOnly?: boolean }) {
  const { t } = useTranslator()
  return (
    <div className="eq-nav-report">
      {reportChoices.map(({ href, label, icon: Icon, tone }) => (
        <IconTip key={href} label={t(label)} enabled={iconsOnly}>
          <Link href={href} onClick={close} className={`eq-nav-report-link eq-pastel-${tone}`}>
            <Icon size={21} weight="bold" aria-hidden />
            <span className="eq-nav-label">{t(label)}</span>
          </Link>
        </IconTip>
      ))}
    </div>
  )
}

/** Bottom sheet that floats over the page and never pushes it. */
function Sheet({ title, trigger, children }: {
  title: string
  trigger: ReactElement
  children: (close: () => void) => ReactNode
}) {
  const { t } = useTranslator()
  const [open, setOpen] = useState(false)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const anchor = useRef<HTMLButtonElement>(null)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setHost(anchor.current?.closest<HTMLElement>(".eq-theme") ?? null)
      }}
    >
      <Dialog.Trigger ref={anchor} render={trigger} />
      <Dialog.Portal container={host}>
        <Dialog.Backdrop className={styles.backdrop} data-sheet />
        <Elevated offset={4} render={<Dialog.Popup className={`${styles.sheet} eq-nav-sheet`} />}>
          <div className={styles.sheetHead}>
            <Dialog.Title className={styles.title}>{title}</Dialog.Title>
            <Dialog.Close className="eq-icon-link" aria-label={t("nav.closeNavigation")}>
              <XIcon size={20} aria-hidden />
            </Dialog.Close>
          </div>
          {children(() => setOpen(false))}
        </Elevated>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function TabBar({ role, active, counts, languageChoices }: {
  role: Role
  active: string | undefined
  counts: Counts
  languageChoices: ReactNode
}) {
  const { t } = useTranslator()
  const items = tabs[role]
  const elsewhere = !items.some((tab) => tab !== "report" && tab.href === active)
  return (
    <nav className="eq-tabbar" aria-label={t("nav.workspaceNavigation")}>
      {items.map((tab) => {
        if (tab === "report") {
          return (
            <Sheet
              key={tab}
              title={t("nav.whatHappened")}
              trigger={
                <button type="button" className="eq-tab eq-tab-report">
                  <span className="eq-tab-icon"><PlusIcon size={24} weight="bold" aria-hidden /></span>
                  <span className="eq-tab-label">{t("nav.tabReport")}</span>
                </button>
              }
            >
              {(close) => <ReportLinks close={close} />}
            </Sheet>
          )
        }
        const { href, label, icon: Icon } = tab
        const current = href === active
        return (
          <Link key={href} href={href} className="eq-tab" aria-current={current ? "page" : undefined}>
            <span className="eq-tab-icon">
              <Icon size={23} weight={current ? "fill" : "regular"} aria-hidden />
              <Count item={tab} counts={counts} />
            </span>
            <span className="eq-tab-label">{t(label)}</span>
          </Link>
        )
      })}
      <Sheet
        title={t("nav.menu")}
        trigger={
          <button type="button" className="eq-tab" data-current={elsewhere || undefined}>
            <span className="eq-tab-icon"><ListIcon size={23} weight={elsewhere ? "bold" : "regular"} aria-hidden /></span>
            <span className="eq-tab-label">{t("nav.menu")}</span>
          </button>
        }
      >
        {(close) => (
          <nav className="eq-mobile-nav" aria-label={t("nav.menu")}>
            {navigation[role].map(({ heading, items: links }) => (
              <div className="eq-nav-group" key={heading ?? "everyday"}>
                {heading && <h3 className="eq-nav-section">{t(heading)}</h3>}
                <NavLinks items={links} active={active} counts={counts} close={close} />
              </div>
            ))}
            <div className="eq-nav-group">
              <h3 className="eq-nav-section">{t("nav.settings")}</h3>
              <Link href="/account" className="eq-nav-link" onClick={close}>
                <UserCircleIcon size={21} aria-hidden />
                <span className="eq-nav-label">{t("nav.myAccount")}</span>
              </Link>
              <div className="eq-mobile-settings">
                {languageChoices}
                <ThemeToggle />
              </div>
              <SignOutButton />
            </div>
          </nav>
        )}
      </Sheet>
    </nav>
  )
}

export function WorkspaceShell({
  account,
  children,
  unread,
  pending = 0,
  listings = 0,
  collapsed: initiallyCollapsed = false,
  languageSwitcher,
  languageChoices,
}: {
  account: Pick<Account, "name" | "role">
  children: ReactNode
  unread: number
  /** Claims waiting for a decision. Only custodians see this count. */
  pending?: number
  /** Listings our rules want a custodian to look at. */
  listings?: number
  /** The remembered choice to show the sidebar as icons only. */
  collapsed?: boolean
  languageSwitcher: ReactNode
  /** The full language list for the phone menu. Falls back to the switcher. */
  languageChoices?: ReactNode
}) {
  const { t, number } = useTranslator()
  const pathname = usePathname()
  const motionDisabled = useMotionDisabled()
  const [collapsed, setCollapsed] = useState(initiallyCollapsed)
  const counts = { unread, pending, listings }
  const active = activeHref(account.role, pathname)
  const initials = account.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((name) => name.at(0))
    .join("")
  const toggleLabel = t(collapsed ? "nav.expand" : "nav.collapse")

  function toggle() {
    setCollapsed(!collapsed)
    rememberSidebar(!collapsed)
  }

  return (
    <div className="eq-workspace-canvas">
      <div className="eq-workspace" data-collapsed={collapsed || undefined}>
        <a href="#eq-main" className="eq-skip">
          {t("nav.skipToContent")}
        </a>
        <aside className="eq-sidebar">
          <Brand />
          {account.role === "Reporter" && <ReportLinks iconsOnly={collapsed} />}
          <FluidHover as="nav" className="eq-sidebar-nav" selector=".eq-nav-link" aria-label={t("nav.workspaceNavigation")}>
            {navigation[account.role].map(({ heading, items, collapsible }) =>
              collapsible && heading && !collapsed ? (
                <MoreGroup key={heading} heading={t(heading)} items={items} active={active} counts={counts} />
              ) : (
                <div className="eq-nav-group" key={heading ?? "everyday"}>
                  {heading && <h2 className="eq-nav-section">{t(heading)}</h2>}
                  <NavLinks items={items} active={active} counts={counts} iconsOnly={collapsed} />
                </div>
              )
            )}
          </FluidHover>
          <div className="eq-sidebar-bottom">
            <SignOutButton iconOnly={collapsed} />
            <IconTip label={toggleLabel} enabled>
              <button
                type="button"
                className="eq-icon-link"
                aria-label={toggleLabel}
                aria-pressed={collapsed}
                onClick={toggle}
              >
                <SidebarSimpleIcon size={20} aria-hidden />
              </button>
            </IconTip>
          </div>
        </aside>
        <div className="eq-workspace-content">
          <header className="eq-topbar">
            <div className="eq-mobile-top">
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
      <TabBar
        role={account.role}
        active={active}
        counts={counts}
        languageChoices={languageChoices ?? languageSwitcher}
      />
    </div>
  )
}

export function MissingPage() {
  const { t } = useTranslator()
  return (
    <EmptyState
      title={t("nav.pageUnavailable")}
      detail={t("nav.checkTheLinkOrReturnToYour")}
      action={<ActionLink href="/workspace/dashboard">{t("nav.backToDashboard")}</ActionLink>}
    />
  )
}
