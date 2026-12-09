import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { InfoIcon, PlusIcon } from "lucide-react"
import { Fragment } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { AccountBox, AccountRow } from "@/features/account/AccountBox"
import { useLeaveWorkspace } from "@/features/account/queries"
import { ApiError, useSignup, type Membership } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useEnumText } from "@/lib/enums"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

const TONES = ["bg-primary", "bg-good", "bg-chart-1", "bg-warn"]

function tone(id: string) {
  let n = 0
  for (const c of id) n = (n + c.charCodeAt(0)) % TONES.length
  return TONES[n]
}

export function WorkspaceMark({ id, name, logo }: { id: string; name: string; logo?: string }) {
  if (logo) return <img src={logo} alt="" className="size-8 shrink-0 rounded-md object-cover" />
  return (
    <span
      aria-hidden
      className={`grid size-8 shrink-0 place-items-center rounded-md text-sm font-medium text-white ${tone(id)}`}
    >
      {[...name.trim()][0]?.toLocaleUpperCase()}
    </span>
  )
}

const linkClass = "font-medium text-primary underline-offset-4 hover:underline"

function useLeave() {
  const { t } = useLingui()
  const [confirm, dialog] = useConfirm()
  const leave = useLeaveWorkspace()
  const run = (m: Membership, mailboxes?: string[]) => {
    const name = m.workspace.name
    leave.mutate(
      { ws: m.workspace.id, mailboxes: mailboxes?.map((inbox_id) => ({ inbox_id, action: "delete" as const })) },
      {
        onSuccess: () => toast(t`You left ${name}`),
        onError: (err) => {
          const ids =
            (err instanceof ApiError &&
              err.code === "personal_mailbox" &&
              (err.body as { inbox_ids?: string[] })?.inbox_ids) ||
            []
          if (ids.length === 0) return
          leave.reset()
          const n = ids.length
          confirm({
            title: <Trans>Delete your personal mailboxes in {name}?</Trans>,
            description: (
              <Plural
                value={n}
                one="You own # personal mailbox there. Leaving deletes it with its conversations. To hand it to someone instead, ask an owner or admin of the workspace before you leave."
                other="You own # personal mailboxes there. Leaving deletes them with their conversations. To hand them to someone instead, ask an owner or admin of the workspace before you leave."
              />
            ),
            confirm: <Trans>Delete and leave</Trans>,
            run: () => run(m, ids),
          })
        },
      }
    )
  }
  const ask = (m: Membership) => {
    const name = m.workspace.name
    confirm({
      title: <Trans>Leave {name}?</Trans>,
      description: (
        <Trans>
          You lose access to its conversations at once and your private drafts there are deleted. You can come back only
          when someone invites you again.
        </Trans>
      ),
      confirm: <Trans>Leave</Trans>,
      run: () => run(m),
    })
  }
  return { ask, dialog, busy: leave.isPending, error: leave.error }
}

export function Workspaces() {
  const { me, workspaceId, switchWorkspace } = useSession()
  const text = useEnumText()
  const signup = useSignup()
  const leave = useLeave()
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
        <>
          <span className="min-w-0 flex-1">
            <Trans>You can rejoin a workspace you leave only when you are invited again.</Trans>
          </span>
          {signup === "open" && (
            <LinkButton variant="outline" size="sm" to="/workspaces/new">
              <PlusIcon data-icon="inline-start" />
              <Trans>New workspace</Trans>
            </LinkButton>
          )}
          {leave.dialog}
        </>
      }
    >
      {leave.error && (
        <li className="p-4">
          <ErrorAlert error={leave.error} />
        </li>
      )}
      {me.memberships.map((m) => {
        const current = m.workspace.id === workspaceId
        const name = m.workspace.name
        return (
          <Fragment key={m.workspace.id}>
            <AccountRow
              icon={<WorkspaceMark id={m.workspace.id} name={name} logo={m.workspace.logo_url} />}
              title={
                <>
                  <span className="truncate">{name}</span>
                  {current && (
                    <Badge variant="outline">
                      <Trans>Open now</Trans>
                    </Badge>
                  )}
                </>
              }
              text={
                <>
                  {text.role[m.role]}
                  {" · "}
                  {m.only_owner ? (
                    <Trans>only owner</Trans>
                  ) : (
                    <Plural value={m.inbox_count} one="# product" other="# products" />
                  )}
                </>
              }
              end={
                <>
                  {current ? (
                    m.role !== "agent" && (
                      <LinkButton variant="ghost" size="sm" to="/settings/workspace">
                        <Trans>Settings</Trans>
                      </LinkButton>
                    )
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => switchWorkspace(m.workspace.id, "/")}>
                      <Trans>Open</Trans>
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground"
                    disabled={m.only_owner || leave.busy}
                    onClick={() => leave.ask(m)}
                  >
                    <Trans>Leave…</Trans>
                  </Button>
                </>
              }
            />
            {m.only_owner && (
              <li className="flex items-start gap-2 bg-band px-4 py-2.5 text-sm text-muted-foreground sm:px-5">
                <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>
                  <Trans>
                    To leave {name}, first{" "}
                    <button
                      type="button"
                      className={linkClass}
                      onClick={() => switchWorkspace(m.workspace.id, "/team")}
                    >
                      make another member an owner
                    </button>
                    ; the only owner cannot leave.
                  </Trans>
                </span>
              </li>
            )}
          </Fragment>
        )
      })}
    </AccountBox>
  )
}
