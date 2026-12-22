import { Trans } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"

export function SubmitRow({
  submit,
  busy,
  ready = true,
  destructive,
  locked,
  start,
  onCancel,
}: {
  submit: React.ReactNode
  busy?: boolean
  ready?: boolean
  destructive?: boolean
  locked?: boolean
  start?: React.ReactNode
  onCancel: () => void
}) {
  return (
    <DialogFooter>
      {start}
      <Button type="button" variant="outline" disabled={locked} onClick={onCancel}>
        <Trans>Cancel</Trans>
      </Button>
      <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={busy || !ready}>
        {busy && <Spinner data-icon="inline-start" />}
        {submit}
      </Button>
    </DialogFooter>
  )
}
