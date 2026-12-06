import { Trans } from "@lingui/react/macro"
import { BuildingIcon, ChevronRightIcon, LogOutIcon, UserRoundIcon } from "lucide-react"
import { Link, useNavigate } from "react-router"

import { ListRow } from "@/components/common/ListRow"
import { Button } from "@/components/ui/button"
import { AuthHeading, AuthLayout } from "@/features/auth/AuthLayout"
import { DeleteAccountButton } from "@/features/auth/DeleteAccountButton"
import type { Me } from "@/lib/api"
import { useSignOut } from "@/lib/session"

export function NoWorkspace({ email }: { email: string }) {
  const signOut = useSignOut()
  const navigate = useNavigate()
  return (
    <AuthLayout>
      <AuthHeading icon={<BuildingIcon />} tone="muted" title={<Trans>You are not in a workspace yet</Trans>}>
        <Trans>
          Yuva on this server is invite only. Ask an owner or admin of your team's workspace for an invitation.
        </Trans>
      </AuthHeading>
      <p className="border-y border-line-soft py-3 font-mono text-small break-words text-fg2">{email}</p>
      <div className="mt-8 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={async () => {
            await signOut()
            navigate("/sign-in", { replace: true })
          }}
        >
          <LogOutIcon />
          <Trans>Sign out</Trans>
        </Button>
        <DeleteAccountButton email={email} size="lg" />
      </div>
      <p className="mt-8 border-t border-line-soft pt-5 text-small text-muted-foreground">
        <Trans>Here to follow discussions on documentation sites?</Trans>{" "}
        <Link to="/account" className="inline-flex items-center gap-1 text-brand underline-offset-4 hover:underline">
          <UserRoundIcon className="size-3.5" />
          <Trans>Open your reader account</Trans>
        </Link>
      </p>
    </AuthLayout>
  )
}

export function WorkspacePicker({ me, onChoose }: { me: Me; onChoose: (id: string) => void }) {
  return (
    <AuthLayout>
      <AuthHeading title={<Trans>Choose a workspace</Trans>} />
      <ul className="m-0 flex list-none flex-col border-t border-hairline p-0">
        {me.memberships.map((m) => (
          <ListRow
            key={m.workspace.id}
            onClick={() => onChoose(m.workspace.id)}
            title={m.workspace.name}
            meta={<ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />}
          />
        ))}
      </ul>
    </AuthLayout>
  )
}
