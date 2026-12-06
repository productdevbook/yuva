import { Trans } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { useConfirm } from "@/lib/confirm"

export function DeletePart({
  name,
  text,
  label,
  error,
  busy,
  onDelete,
}: {
  name: string
  text: React.ReactNode
  label: React.ReactNode
  error: unknown
  busy: boolean
  onDelete: () => void
}) {
  const [confirm, dialog] = useConfirm()
  return (
    <SettingsPart title={<Trans>Delete</Trans>} text={text}>
      <ErrorAlert error={error} />
      <Button
        variant="destructive"
        className="self-start"
        disabled={busy}
        onClick={() =>
          confirm({ title: <Trans>Delete {name}?</Trans>, description: text, confirm: label, run: onDelete })
        }
      >
        {label}
      </Button>
      {dialog}
    </SettingsPart>
  )
}
