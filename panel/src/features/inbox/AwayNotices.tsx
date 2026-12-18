import { Trans, useLingui } from "@lingui/react/macro"
import { CalendarOffIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import type { InboxAddress } from "@/features/inbox/address"
import { useNow } from "@/hooks/use-now"
import { absenceDays, isRunning, writesMailbox } from "@/lib/mailbox"
import { useMyZone } from "@/lib/me"
import { useInboxes } from "@/lib/workspace"
import { dayLabel } from "@/lib/zones"

export function AwayNotices({ address: { scope, inbox: only } }: { address: InboxAddress }) {
  const { i18n } = useLingui()
  const zone = useMyZone()
  const now = useNow(60_000)
  const all = useInboxes().data ?? []
  return (scope?.inboxes ?? all).map((inbox) => {
    const away = inbox.mailbox?.out_of_office
    if (!away || !isRunning(away, now) || (only && only !== inbox.id)) return null
    const name = inbox.name
    const date = dayLabel(absenceDays(away, zone).last, i18n.locale)
    return (
      <Alert key={inbox.id} role="status">
        <CalendarOffIcon />
        <AlertDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="min-w-0 flex-1 basis-48 text-foreground">
            <Trans>
              Out of office is on until {date}: {name} answers mail by itself.
            </Trans>
          </span>
          <Link to={`/settings/inboxes/${inbox.id}?tab=away`}>
            {writesMailbox(inbox) ? <Trans>Change</Trans> : <Trans>Show</Trans>}
          </Link>
        </AlertDescription>
      </Alert>
    )
  })
}
