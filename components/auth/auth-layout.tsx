import Link from "next/link"
import { SparkleIcon } from "@phosphor-icons/react/dist/ssr"
import type { ReactNode } from "react"

import { Mascot } from "@/components/workspace/ui"

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="demo-auth">
      <div className="demo-auth-visual">
        <Link href="/" className="demo-brand" aria-label="EquistaAI home">
          <span className="demo-brand-mark">
            <SparkleIcon size={21} weight="fill" aria-hidden />
          </span>
          <span>
            equista<span className="demo-brand-ai">ai</span>
          </span>
        </Link>
        <div className="demo-auth-art" aria-hidden>
          <span className="demo-auth-orbit" />
          <span className="demo-auth-orbit demo-auth-orbit-small" />
          <SparkleIcon className="demo-auth-sparkle" size={62} weight="fill" />
          <Mascot eager />
        </div>
        <div className="demo-auth-intro">
          <small>CAMPUS LOST &amp; FOUND</small>
          <p>Bring lost things home.</p>
        </div>
      </div>
      <div className="demo-auth-content">
        <div className="demo-auth-inner">{children}</div>
      </div>
    </main>
  )
}
