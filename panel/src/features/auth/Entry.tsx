import { Trans } from "@lingui/react/macro"
import { ChevronRightIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { Button } from "@/components/ui/button"
import { WorkspaceMark } from "@/app/WorkspaceMenu"
import { AuthLayout } from "@/features/auth/AuthLayout"
import { CreateWorkspace } from "@/features/auth/CreateWorkspace"
import { useSignup, type Me } from "@/lib/api"
import { useSignOut } from "@/lib/session"
import { useEnumText } from "@/lib/enums"

export function SignOutButton() {
  const signOut = useSignOut()
  const { replace } = useRouter()
  return (
    <Button
      variant="link"
      size="sm"
      className="h-auto px-0 text-[13px] text-link"
      onClick={() => void signOut().then(() => replace("/sign-in", { block: false }))}
    >
      <Trans>Sign out</Trans>
    </Button>
  )
}

export function NoWorkspace({ email }: { email: string }) {
  return (
    <AuthLayout
      title={<Trans>You are not in a workspace yet</Trans>}
      description={
        <Trans>
          Yuva on this server is invite only. Ask an owner or admin of your team's workspace for an invitation.
        </Trans>
      }
    >
      <p className="break-words">{email}</p>
      <div className="flex justify-center">
        <SignOutButton />
      </div>
    </AuthLayout>
  )
}

export function WorkspacePicker({ me, onChoose }: { me: Me; onChoose: (id: string) => void }) {
  const { role } = useEnumText()
  const signup = useSignup()
  const [creating, setCreating] = useState(false)
  const email = me.person.email
  if (creating) return <CreateWorkspace me={me} onCancel={() => setCreating(false)} onCreated={onChoose} />
  return (
    <AuthLayout title={<Trans>Choose a workspace</Trans>} description={<Trans>You are signed in as {email}.</Trans>}>
      <div className="flex flex-col gap-2">
        {me.memberships.map((m) => (
          <button
            key={m.workspace.id}
            type="button"
            onClick={() => onChoose(m.workspace.id)}
            className="flex min-h-14 items-center gap-3 rounded-lg border bg-card px-3 py-2.5 text-start outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring"
          >
            <WorkspaceMark name={m.workspace.name} logo={m.workspace.logo_url} className="size-8 text-sm" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-semibold">{m.workspace.name}</span>
              <span className="truncate text-[13px] text-ink-quiet">{role[m.role]}</span>
            </span>
            <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-icon-quiet rtl:rotate-180" />
          </button>
        ))}
      </div>
      {signup === "open" && (
        <Button variant="outline" size="lg" className="w-full" onClick={() => setCreating(true)}>
          <PlusIcon data-icon="inline-start" />
          <Trans>Create workspace</Trans>
        </Button>
      )}
      <div className="flex justify-center">
        <SignOutButton />
      </div>
    </AuthLayout>
  )
}
