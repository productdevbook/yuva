import { Trans } from "@lingui/react/macro"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { reconnectNow, useRealtimeStatus } from "@/lib/realtime"
import { cn } from "@/lib/utils"

export function ConnectionBanner({ className }: { className?: string }) {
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
      className={cn(
        "flex shrink-0 items-center justify-center gap-2 border-b border-hairline bg-muted px-4 py-1 text-small",
        className
      )}
    >
      <span className="size-1.5 shrink-0 rounded-full bg-destructive" />
      <span className="min-w-0 truncate">
        <Trans>Connection lost. Reconnecting…</Trans>
      </span>
      <Button variant="plain" size="bar" onClick={reconnectNow}>
        <Trans>Retry now</Trans>
      </Button>
    </div>
  )
}
