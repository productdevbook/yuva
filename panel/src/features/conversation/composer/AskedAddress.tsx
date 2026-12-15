import { Trans } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import type { Reply } from "@/features/conversation/composer/useReply"

export function AskedAddress({ reply }: { reply: Reply }) {
  const { asked, trusted, to, contactAddress, pickTo } = reply
  if (!asked) return null
  const chosen = to === asked
  const other = chosen ? contactAddress : asked
  return (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span className="min-w-0 break-words">
        {chosen ? (
          <Trans>The sender asked for answers at this address.</Trans>
        ) : trusted ? (
          <Trans>The sender asked for answers at {asked}.</Trans>
        ) : (
          <Trans>This mail asks for answers at {asked}, but its sender could not be verified.</Trans>
        )}
      </span>
      {other && (
        <Button type="button" variant="outline" size="xs" className="max-w-full" onClick={() => pickTo(other)}>
          <span className="truncate">
            <Trans>Send to {other}</Trans>
          </span>
        </Button>
      )}
    </div>
  )
}

export function NoEarlierMail({ reply: { newcomer } }: { reply: Reply }) {
  if (!newcomer) return null
  return (
    <p className="min-w-0 text-xs break-words text-muted-foreground">
      <Trans>{newcomer} is on no earlier mail of this conversation, so none of it is added to this reply.</Trans>
    </p>
  )
}
