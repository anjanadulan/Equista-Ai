"use client"

import { Feedback } from "@/components/workspace/ui"

export default function WorkspaceError({ retry }: { retry: () => void }) {
  return (
    <main className="demo-centered">
      <Feedback
        tone="error"
        title="The workspace is temporarily unavailable"
        detail="Try loading the page again in a moment. If the problem continues, contact your campus administrator."
        action={{ label: "Try again", onClick: retry }}
        href="/"
        linkLabel="Back to campus lost and found"
      />
    </main>
  )
}
