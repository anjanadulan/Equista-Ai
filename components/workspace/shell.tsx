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
  MagnifyingGlassIcon,
  MapPinIcon,
  ShieldCheckIcon,
  SparkleIcon,
  SquaresFourIcon,
  StackIcon,
  TagIcon,
  UserListIcon,
  UserCircleIcon,
} from "@phosphor-icons/react"
import { AnimatePresence, motion, useIsPresent } from "motion/react"
import { useState, ViewTransition, type ReactNode } from "react"
import { SignOutButton } from "@/components/auth/sign-out-button"
import { FluidHover } from "@/components/ui/fluid-hover"
import { useMotionDisabled } from "@/components/ui/motion-provider"
import { spring } from "@/lib/springs"
import type { Account } from "@/lib/workspace/model"
import { Action, Feedback, Mascot } from "./ui"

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

function MobileNavigation({ children, label }: { children: ReactNode; label: string }) {
  const present = useIsPresent()
  const disabled = useMotionDisabled()
  return (
    <motion.nav
      id="eq-mobile-nav"
      className="eq-mobile-nav"
      aria-label={label}
      inert={!present}
      initial={disabled ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={disabled ? undefined : { opacity: 0, y: -6, transition: spring.moderate.exit }}
      transition={disabled ? { duration: 0 } : spring.moderate}
    >
      {children}
    </motion.nav>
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
  const [mobileOpen, setMobileOpen] = useState(false)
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
          <div className="eq-sidebar-profile">
            <span className="eq-avatar" aria-hidden>
              {initials}
            </span>
            <span>
              <strong>{account.name}</strong>
              <small>{displayValue(translator, account.role)}</small>
            </span>
          </div>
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
              <Action
                variant="plain"
                aria-label={mobileOpen ? t("nav.closeNavigation") : t("nav.openNavigation")}
                aria-expanded={mobileOpen}
                aria-controls="eq-mobile-nav"
                onClick={() => setMobileOpen(!mobileOpen)}
              >
                <ListIcon size={23} aria-hidden />
              </Action>
              <Brand />
            </div>
          </div>
          <div className="eq-topbar-actions">
            <Link
              href="/account"
              className="eq-icon-link eq-account-link"
              aria-label={t("nav.myAccount")}
            >
              <UserCircleIcon size={22} aria-hidden />
            </Link>
            <div className="eq-desktop-sign-out">
              <SignOutButton />
            </div>
            <Link
              className="eq-icon-link"
              href="/workspace/search"
              aria-label={t("nav.searchItems")}
            >
              <MagnifyingGlassIcon size={20} aria-hidden />
            </Link>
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
        <AnimatePresence initial={false}>
          {mobileOpen && (
            <MobileNavigation label={t("nav.workspaceNavigation")}>
              <NavLinks links={links} close={() => setMobileOpen(false)} />
              {account.role !== "Reporter" && (
                <span className="eq-nav-section">{t("nav.myItems")}</span>
              )}
              <NavLinks links={personalLinks} close={() => setMobileOpen(false)} />
              <SignOutButton />
            </MobileNavigation>
          )}
        </AnimatePresence>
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
