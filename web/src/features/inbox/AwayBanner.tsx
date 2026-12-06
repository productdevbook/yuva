import { Trans } from "@lingui/react/macro"
import { ClockIcon } from "lucide-react"

import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useSetAvailability } from "@/lib/availability"
import { useSession } from "@/lib/session"

export function AwayBanner() {
  const { me } = useSession()
  const set = useSetAvailability()
  if (me.person.availability !== "away") return null
  return (
    <Alert
      role="status"
      className="flex items-center gap-2.5 rounded-panel border-0 bg-note py-2.5 ps-3 pe-2 text-small text-note-ink"
      data-testid="away-banner"
    >
      <ClockIcon className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1">
        <Trans>You are away. Live chat shows nobody available and notifications pause.</Trans>
      </span>
      <Button
        variant="outline"
        size="sm"
        className="h-7 shrink-0 rounded-lg bg-card text-foreground"
        onClick={() => set.mutate("auto")}
        disabled={set.isPending}
      >
        <Trans>I'm back</Trans>
      </Button>
    </Alert>
  )
}
