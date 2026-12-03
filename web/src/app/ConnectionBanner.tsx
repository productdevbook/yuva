import { Trans } from "@lingui/react/macro"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { reconnectNow, useRealtimeStatus } from "@/lib/realtime"

export function ConnectionBanner() {
  const offline = useRealtimeStatus() === "offline"
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!offline) return
    const id = setTimeout(() => setLate(true), 1500)
    return () => {
      clearTimeout(id)
      setLate(false)
    }
  }, [offline])
  if (!offline || !late) return null
  return (
    <div
      role="status"
      data-testid="offline-banner"
      className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4"
    >
      <div className="pointer-events-auto flex items-center gap-3 rounded-full border bg-card py-1 ps-4 pe-1 text-body shadow-pop">
        <span className="size-1.5 shrink-0 rounded-full bg-destructive" />
        <span>
          <Trans>Connection lost. Reconnecting…</Trans>
        </span>
        <Button variant="ghost" size="sm" onClick={reconnectNow}>
          <Trans>Retry now</Trans>
        </Button>
      </div>
    </div>
  )
}
