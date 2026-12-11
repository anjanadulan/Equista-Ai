import { Feedback } from "@/components/workspace/ui"

export default function NotFound() {
  return (
    <Feedback
      title="Item unavailable"
      detail="Check the link or return to your dashboard."
      href="/workspace/dashboard"
      linkLabel="Back to dashboard"
    />
  )
}
