import { Trans } from "@lingui/react/macro"
import { MessageCircleIcon } from "lucide-react"

import { PersonAvatar } from "@/components/PersonAvatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useMe } from "@/lib/session"

export function DraftPreview({ client }: { client: string }) {
  const me = useMe().data?.person
  const name = me?.name || me?.email || ""
  return (
    <>
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <MessageCircleIcon className="size-4 shrink-0" />
        <Trans>A reply {client} writes waits in the conversation like this</Trans>
      </p>
      <div aria-hidden className="flex gap-3 rounded-lg border bg-card p-3 text-sm">
        <PersonAvatar name={name} size="sm" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium">{name}</span>
            <span className="text-muted-foreground">
              <Trans>through {client}</Trans>
            </span>
            <Badge variant="secondary">
              <Trans>Draft</Trans>
            </Badge>
          </div>
          <p>
            <Trans>Hello, we have refunded your order. The amount reaches your card within 3 working days.</Trans>
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" tabIndex={-1}>
              <Trans>Edit</Trans>
            </Button>
            <Button size="sm" tabIndex={-1}>
              <Trans>Send</Trans>
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}
