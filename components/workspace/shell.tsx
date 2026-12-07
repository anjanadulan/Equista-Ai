"use client"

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
import { useState, type ReactNode } from "react"
import { SignOutButton } from "@/components/auth/sign-out-button"
import type { Account } from "@/lib/workspace/model"
import { Action, Feedback, Mascot } from "./ui"

const dashboard = {
  label: "Dashboard",
  href: "/workspace/dashboard",
  icon: HouseSimpleIcon,
}

const explore = {
  label: "Explore items",
  href: "/workspace/search",
  icon: CompassIcon,
}

const inboxLink = { label: "Inbox", href: "/workspace/inbox", icon: BellIcon }

const personalLinks = [
  explore,
  { label: "My reports", href: "/workspace/reports", icon: StackIcon },
  { label: "My tags", href: "/workspace/tags", icon: TagIcon },
  { label: "My claims", href: "/workspace/claims", icon: IdentificationCardIcon },
  inboxLink,
  { label: "Rewards", href: "/workspace/rewards", icon: GiftIcon },
]

const navigation = {
  Reporter: [dashboard],
  Custodian: [
    dashboard,
    { label: "Review queue", href: "/workspace/review", icon: ClipboardTextIcon },
    { label: "Desk", href: "/workspace/desk", icon: StackIcon },
    { label: "Moderation", href: "/workspace/moderation", icon: ShieldCheckIcon },
  ],
  Administrator: [
    dashboard,
    { label: "Staff roles", href: "/workspace/admin/staff", icon: UserListIcon },
    { label: "Categories", href: "/workspace/admin/categories", icon: TagIcon },
    { label: "Campus zones", href: "/workspace/admin/zones", icon: MapPinIcon },
    { label: "Desk storage", href: "/workspace/desk/locations", icon: StackIcon },
    { label: "Matching jobs", href: "/workspace/admin/matching", icon: StackIcon },
    { label: "Audit trail", href: "/workspace/admin/audit", icon: BookOpenIcon },
    { label: "Analytics", href: "/workspace/admin/analytics", icon: ChartBarIcon },
  ],
}

export function Brand() {
  return (
    <Link href="/workspace" className="eq-brand" aria-label="EquistaAI workspace">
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
  links: typeof personalLinks
  close?: () => void
}) {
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
        {label}
      </Link>
    )
  })
}

export function WorkspaceShell({
  account,
  children,
  unread,
}: {
  account: Pick<Account, "name" | "role">
  children: ReactNode
  unread: number
}) {
  const pathname = usePathname()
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
        Skip to content
      </a>
      <aside className="eq-sidebar">
        <Brand />
        <nav aria-label="Workspace navigation">
          <NavLinks links={links} />
          {account.role !== "Reporter" && (
            <span className="eq-nav-section">My items</span>
          )}
          <NavLinks links={personalLinks} />
        </nav>
        <div className="eq-sidebar-bottom">
          <div className="eq-sidebar-pip">
            <Mascot />
            <span>Pip’s campus desk</span>
          </div>
          <div className="eq-sidebar-profile">
            <span className="eq-avatar" aria-hidden>
              {initials}
            </span>
            <span>
              <strong>{account.name}</strong>
              <small>{account.role}</small>
            </span>
          </div>
        </div>
      </aside>
      <div className="eq-workspace-content">
        <header className="eq-topbar">
          <div className="eq-topbar-left">
            <div className="eq-crumb">
              <SquaresFourIcon weight="duotone" size={20} aria-hidden />{" "}
              <span>Campus desk</span>
              <span aria-hidden>/</span>
              <strong>{current?.label ?? account.role}</strong>
            </div>
            <div className="eq-mobile-top">
              <Action
                variant="plain"
                aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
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
              aria-label="My account"
            >
              <UserCircleIcon size={22} aria-hidden />
            </Link>
            <div className="eq-desktop-sign-out">
              <SignOutButton />
            </div>
            <Link
              className="eq-icon-link"
              href="/workspace/search"
              aria-label="Search items"
            >
              <MagnifyingGlassIcon size={20} aria-hidden />
            </Link>
            <Link
              className="eq-icon-link"
              href="/workspace/inbox"
              prefetch={false}
              aria-label={unread ? "Inbox, " + unread + " unread" : "Inbox"}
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
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
            <span className="eq-avatar eq-topbar-avatar" aria-hidden>
              {initials}
            </span>
          </div>
        </header>
        {mobileOpen && (
          <nav
            id="eq-mobile-nav"
            className="eq-mobile-nav"
            aria-label="Workspace navigation"
          >
            <NavLinks links={links} close={() => setMobileOpen(false)} />
            {account.role !== "Reporter" && (
              <span className="eq-nav-section">My items</span>
            )}
            <NavLinks links={personalLinks} close={() => setMobileOpen(false)} />
            <SignOutButton />
          </nav>
        )}
        <main className="eq-main" id="eq-main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  )
}

export function MissingPage() {
  return (
    <Feedback
      tone="error"
      title="Page unavailable"
      detail="Check the link or return to your dashboard."
      href="/workspace/dashboard"
      linkLabel="Back to dashboard"
    />
  )
}
