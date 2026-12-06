import { useLingui } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { toast } from "@/lib/toast"

export type Removal = { label?: string; description: React.ReactNode; run: (id: string) => Promise<unknown> }

export function RemoveButton({ removal, id, onDone }: { removal: Removal; id: string; onDone: () => void }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const [confirm, dialog] = useConfirm()
  const what = removal.label ?? t`Delete`
  return (
    <>
      <Button
        type="button"
        variant="destructive"
        className="sm:me-auto"
        onClick={() =>
          confirm({
            title: what,
            description: removal.description,
            confirm: what,
            run: () =>
              removal
                .run(id)
                .then(onDone)
                .catch((err: unknown) => toast(errorText(err))),
          })
        }
      >
        {what}
      </Button>
      {dialog}
    </>
  )
}
