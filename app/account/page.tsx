import Link from "next/link"

import { AuthLayout } from "@/components/auth/auth-layout"
import { ProfileForm } from "@/components/auth/profile-form"
import { SignOutButton } from "@/components/auth/sign-out-button"
import { requireViewer } from "@/lib/auth/viewer"

const dateFormatter = new Intl.DateTimeFormat("en-LK", {
  dateStyle: "long",
  timeZone: "Asia/Colombo",
})

export default async function AccountPage() {
  const viewer = await requireViewer("/account")
  const memberSince = new Date(viewer.memberSince)

  return (
    <AuthLayout>
      <Link href="/workspace/dashboard" className="demo-back">
        ← Workspace
      </Link>
      <h1>Your account</h1>
      <dl className="demo-account-details">
        <div>
          <dt>Campus email</dt>
          <dd>{viewer.email}</dd>
        </div>
        <div>
          <dt>Role</dt>
          <dd>{viewer.role}</dd>
        </div>
        <div>
          <dt>Member since</dt>
          <dd>
            <time dateTime={memberSince.toISOString()}>
              {dateFormatter.format(memberSince)}
            </time>
          </dd>
        </div>
      </dl>
      <ProfileForm name={viewer.name} />
      <div className="demo-auth-links">
        <SignOutButton />
      </div>
    </AuthLayout>
  )
}
