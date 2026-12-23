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
    <button
      type="button"
      className="y-lk y-s13"
      onClick={() => void signOut().then(() => replace("/sign-in", { block: false }))}
    >
      <Trans>Sign out</Trans>
    </button>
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
      <p className="break-words">
        <bdi>{email}</bdi>
      </p>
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
          <button key={m.workspace.id} type="button" onClick={() => onChoose(m.workspace.id)} className="y-bt y-wbtn">
            <WorkspaceMark name={m.workspace.name} logo={m.workspace.logo_url} className="size-8 text-sm" />
            <span className="y-grow y-col text-start">
              <b className="y-b6 y-el">{m.workspace.name}</b>
              <span className="y-s13 y-q y-el">{role[m.role]}</span>
            </span>
            <ChevronRightIcon aria-hidden className="y-i size-4 rtl:rotate-180" />
          </button>
        ))}
      </div>
      {signup === "open" && (
        <Button variant="outline" size="lg" className="y-lg w-full" onClick={() => setCreating(true)}>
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
