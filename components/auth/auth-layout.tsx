import Link from "next/link"
import { SparkleIcon } from "@phosphor-icons/react/dist/ssr"
import type { ReactNode } from "react"

import { Mascot } from "@/components/workspace/ui"

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="eq-auth">
      <div className="eq-auth-visual">
        <Link href="/" className="eq-brand" aria-label="EquistaAI home">
          <span className="eq-brand-mark">
            <SparkleIcon size={21} weight="fill" aria-hidden />
          </span>
          <span>
            equista<span className="eq-brand-ai">ai</span>
          </span>
        </Link>
        <div className="eq-auth-art" aria-hidden>
          <span className="eq-auth-orbit" />
          <span className="eq-auth-orbit eq-auth-orbit-small" />
          <SparkleIcon className="eq-auth-sparkle" size={62} weight="fill" />
          <Mascot eager />
        </div>
        <div className="eq-auth-intro">
          <small>CAMPUS LOST &amp; FOUND</small>
          <p>Bring lost things home.</p>
        </div>
      </div>
      <div className="eq-auth-content">
        <div className="eq-auth-inner">{children}</div>
      </div>
    </main>
  )
}
