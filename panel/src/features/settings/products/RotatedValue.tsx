import { Trans } from "@lingui/react/macro"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { useConfirm } from "@/lib/confirm"

export function RotatedValue({
  label,
  hint,
  value,
  ask,
  warning,
  busy,
  error,
  onRotate,
}: {
  label: React.ReactNode
  hint: React.ReactNode
  value: string
  ask: React.ReactNode
  warning: React.ReactNode
  busy: boolean
  error: unknown
  onRotate: () => void
}) {
  const [confirm, dialog] = useConfirm()
  return (
    <div className="flex flex-col gap-2 text-sm">
      <span className="font-medium">{label}</span>
      <CopyText value={value} />
      <p className="text-muted-foreground">{hint}</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        disabled={busy}
        onClick={() => confirm({ title: ask, description: warning, confirm: <Trans>Rotate</Trans>, run: onRotate })}
      >
        <Trans>Rotate</Trans>
      </Button>
      <ErrorAlert error={error} />
      {dialog}
    </div>
  )
}
