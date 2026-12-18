import { Trans } from "@lingui/react/macro"
import { ChevronRightIcon } from "lucide-react"
import { useRouter } from "@hamur/adapter-react"

import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemGroup } from "@/components/ui/item"
import { AuthLayout } from "@/features/auth/AuthLayout"
import type { Me } from "@/lib/api"
import { useSignOut } from "@/lib/session"

export function SignOutButton() {
  const signOut = useSignOut()
  const { replace } = useRouter()
  return (
    <Button variant="ghost" onClick={() => void signOut().then(() => replace("/sign-in", { block: false }))}>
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
      footer={<SignOutButton />}
    >
      <p className="break-words">{email}</p>
    </AuthLayout>
  )
}

export function WorkspacePicker({ me, onChoose }: { me: Me; onChoose: (id: string) => void }) {
  return (
    <AuthLayout title={<Trans>Choose a workspace</Trans>} footer={<SignOutButton />}>
      <ItemGroup>
        {me.memberships.map((m) => (
          <Item
            key={m.workspace.id}
            variant="outline"
            size="sm"
            className="text-start"
            render={<button type="button" onClick={() => onChoose(m.workspace.id)} />}
          >
            <ItemContent className="min-w-0">
              <span className="truncate font-medium">{m.workspace.name}</span>
            </ItemContent>
            <ItemActions>
              <ChevronRightIcon className="size-4 rtl:rotate-180" />
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
    </AuthLayout>
  )
}
