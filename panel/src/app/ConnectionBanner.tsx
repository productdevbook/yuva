import { Trans } from "@lingui/react/macro"
import { WifiOffIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { Alert, AlertAction, AlertTitle } from "@/components/ui/alert"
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
    <div className="shrink-0 p-2">
      <Alert role="status">
        <WifiOffIcon />
        <AlertTitle>
          <Trans>Connection lost. Reconnecting…</Trans>
        </AlertTitle>
        <AlertAction>
          <Button variant="outline" size="xs" onClick={reconnectNow}>
            <Trans>Retry now</Trans>
          </Button>
        </AlertAction>
      </Alert>
    </div>
  )
}
