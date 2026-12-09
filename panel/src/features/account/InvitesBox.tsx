import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { useAnswerInvite, useMyInvites } from "@/features/account/queries"
import type { components } from "@/lib/schema.gen"
import { useEnumText } from "@/lib/enums"
import { formatDate } from "@/lib/format"
import { toast } from "@/lib/toast"

type MyInvite = components["schemas"]["MyInvite"]

function Invite({ invite }: { invite: MyInvite }) {
  const { t, i18n } = useLingui()
  const { role: roles } = useEnumText()
  const answer = useAnswerInvite()
  const workspace = invite.workspace.name
  const role = roles[invite.role]
  const until = formatDate(invite.expires_at, i18n.locale)
  const by = invite.invited_by
  const busy = answer.isPending
  return (
    <section className="overflow-hidden rounded-xl border border-warn/30 bg-warn/5">
      <div className="flex gap-3 p-4 sm:px-5">
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-full bg-warn/15 text-warn [&_svg]:size-4"
        >
          <MailIcon />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-medium">
            <Trans>{workspace} invited you</Trans>
          </h2>
          <p className="text-sm text-muted-foreground">
            {by ? (
              <Trans>
                {by} invited you as {role}. The invite is valid until {until}; joining adds {workspace} to your
                workspaces.
              </Trans>
            ) : (
              <Trans>
                You are invited as {role}. The invite is valid until {until}; joining adds {workspace} to your
                workspaces.
              </Trans>
            )}
          </p>
          {answer.error && <ErrorAlert error={answer.error} />}
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-warn/20 bg-card/60 px-4 py-3 text-sm text-muted-foreground sm:px-5">
        <span className="min-w-0 flex-1">
          <Trans>You can also accept the same invite with the link in your e-mail.</Trans>
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() =>
              answer.mutate(
                { id: invite.id, accept: false },
                { onSuccess: () => toast(t`Invite to ${workspace} declined`) }
              )
            }
          >
            <Trans>Decline</Trans>
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              answer.mutate({ id: invite.id, accept: true }, { onSuccess: () => toast(t`You joined ${workspace}`) })
            }
          >
            <Trans>Join</Trans>
          </Button>
        </div>
      </footer>
    </section>
  )
}

export function InvitesBox() {
  const invites = useMyInvites().data ?? []
  return invites.map((invite) => <Invite key={invite.id} invite={invite} />)
}
