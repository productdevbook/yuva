import { Trans } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { AccountBox, AccountRow } from "@/features/account/AccountBox"
import { useSignup } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useSession } from "@/lib/session"

const TONES = ["bg-primary", "bg-good", "bg-chart-1", "bg-warn"]

function tone(id: string) {
  let n = 0
  for (const c of id) n = (n + c.charCodeAt(0)) % TONES.length
  return TONES[n]
}

export function WorkspaceMark({ id, name }: { id: string; name: string }) {
  return (
    <span
      aria-hidden
      className={`grid size-8 shrink-0 place-items-center rounded-md text-sm font-medium text-white ${tone(id)}`}
    >
      {[...name.trim()][0]?.toLocaleUpperCase()}
    </span>
  )
}

export function Workspaces() {
  const { me, workspaceId, switchWorkspace } = useSession()
  const text = useEnumText()
  const signup = useSignup()
  return (
    <AccountBox
      title={<Trans>Workspaces</Trans>}
      text={
        <Trans>
          The workspaces you belong to and your role in each. Your name, passkeys and sessions are shared by all of
          them.
        </Trans>
      }
      foot={
        signup === "open" && (
          <LinkButton variant="outline" size="sm" to="/workspaces/new" className="ms-auto">
            <PlusIcon data-icon="inline-start" />
            <Trans>New workspace</Trans>
          </LinkButton>
        )
      }
    >
      {me.memberships.map((m) => {
        const current = m.workspace.id === workspaceId
        return (
          <AccountRow
            key={m.workspace.id}
            icon={<WorkspaceMark id={m.workspace.id} name={m.workspace.name} />}
            title={
              <>
                <span className="truncate">{m.workspace.name}</span>
                {current && (
                  <Badge variant="outline">
                    <Trans>Open now</Trans>
                  </Badge>
                )}
              </>
            }
            text={text.role[m.role]}
            end={
              current ? (
                m.role !== "agent" && (
                  <LinkButton variant="ghost" size="sm" to="/settings/workspace">
                    <Trans>Settings</Trans>
                  </LinkButton>
                )
              ) : (
                <Button variant="ghost" size="sm" onClick={() => switchWorkspace(m.workspace.id, "/")}>
                  <Trans>Open</Trans>
                </Button>
              )
            }
          />
        )
      })}
    </AccountBox>
  )
}
