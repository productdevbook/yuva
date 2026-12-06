import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, CircleAlertIcon, CloudOffIcon, TriangleAlertIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { SaveStatus } from "@/features/designs/designer/autosave"

export function SaveState({
  status,
  onRetry,
  onChecks,
}: {
  status: SaveStatus
  onRetry: () => void
  onChecks: () => void
}) {
  const { t } = useLingui()
  if (status === "invalid" || status === "error")
    return (
      <Button variant="destructive" size="sm" onClick={status === "invalid" ? onChecks : onRetry}>
        <CircleAlertIcon data-icon="inline-start" />
        {status === "invalid" ? <Trans>Not saved: fix the marked blocks</Trans> : <Trans>Not saved. Try again</Trans>}
      </Button>
    )
  const shown: Record<Exclude<SaveStatus, "invalid" | "error">, [React.ReactNode, string]> = {
    saved: [<CheckIcon key="i" />, t`Saved`],
    dirty: [<Spinner key="i" />, t`Saving…`],
    saving: [<Spinner key="i" />, t`Saving…`],
    offline: [<CloudOffIcon key="i" />, t`Offline, kept on this device`],
    conflict: [<TriangleAlertIcon key="i" />, t`Changed elsewhere`],
  }
  const [icon, text] = shown[status]
  return (
    <span
      role="status"
      title={
        status === "offline" ? t`Offline. Your changes are kept on this device and saved when you are back.` : undefined
      }
      className="flex shrink-0 items-center gap-1.5 text-sm whitespace-nowrap text-muted-foreground [&_svg]:size-3.5"
    >
      {icon}
      <span className="max-lg:sr-only">{text}</span>
    </span>
  )
}
