import { Trans } from "@lingui/react/macro"

import { Alert, AlertDescription } from "@/components/ui/alert"
import type { Message } from "@/lib/api"

export function Warnings({ m }: { m: Message }) {
  const e = m.email
  if (!e || (e.dmarc !== "fail" && !e.unverified_sender)) return null
  return (
    <Alert variant={e.dmarc === "fail" ? "destructive" : "default"}>
      <AlertDescription>
        {e.dmarc === "fail" ? (
          <Trans>The sender's domain did not authorize this mail. It may be forged.</Trans>
        ) : (
          <Trans>
            The visitor typed {e.from} in the chat and has not confirmed it yet. This reply came from that address, so
            it may not be from the visitor.
          </Trans>
        )}
      </AlertDescription>
    </Alert>
  )
}
