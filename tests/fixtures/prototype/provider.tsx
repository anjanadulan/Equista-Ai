"use client"

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react"
import { createFixtureGateway, DemoError } from "./gateway"
import type { Account, Workspace } from "@/lib/workspace/model"
import { Feedback } from "@/components/workspace/ui"

interface DemoContextValue {
  workspace: Workspace | null
  readError: DemoError | null
}

const DemoContext = createContext<DemoContextValue | null>(null)

function asDemoError(error: unknown) {
  return error instanceof DemoError
    ? error
    : new DemoError("failed", "Something went wrong. Try again.")
}

export function DemoProvider({
  actor,
  children,
}: {
  actor: Account
  children: ReactNode
}) {
  const [gateway] = useState(() => createFixtureGateway(undefined, 220, actor))
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [readError, setReadError] = useState<DemoError | null>(null)

  useEffect(() => {
    let active = true
    gateway.getWorkspace().then(
      (value) => {
        if (active) setWorkspace(value)
      },
      (error: unknown) => {
        if (active) setReadError(asDemoError(error))
      }
    )
    return () => {
      active = false
    }
  }, [gateway])

  return (
    <DemoContext.Provider
      value={{
        workspace,
        readError,
      }}
    >
      {children}
    </DemoContext.Provider>
  )
}

function useFixtureState() {
  const context = useContext(DemoContext)
  if (!context) throw new Error("The demo provider is missing.")
  return context
}

export function FixtureBoundary({ children }: { children: ReactNode }) {
  const { workspace, readError } = useFixtureState()
  if (readError || !workspace) {
    return (
      <div className="demo-centered">
        {readError ? (
          <Feedback
            tone="error"
            title="Couldn’t load sample data"
            detail={readError.message}
          />
        ) : (
          <Feedback tone="loading" title="Loading the workspace" />
        )}
      </div>
    )
  }
  return children
}

export function useDemo() {
  const context = useFixtureState()
  if (!context.workspace) throw new Error("The fixture workspace is not ready.")
  return { workspace: context.workspace }
}
