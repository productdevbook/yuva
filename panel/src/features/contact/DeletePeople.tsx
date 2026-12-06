import { Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon, XIcon } from "lucide-react"
import { useState } from "react"

import { IconButton } from "@/components/IconButton"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { usePersonName } from "@/features/contact/name"
import { useDeleteContacts } from "@/features/contact/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Selection } from "@/hooks/use-selection"
import type { Contact, ContactBulkFailure } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { SHORTCUTS } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"

export function DeletePeople({ people, selection }: { people: Contact[]; selection: Selection }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const name = usePersonName()
  const remove = useDeleteContacts()
  const [confirm, dialog] = useConfirm()
  const [failed, setFailed] = useState<ContactBulkFailure[]>([])
  const n = selection.count
  const ask = () =>
    confirm({
      title: <Trans>Delete the selected people ({n})?</Trans>,
      description: (
        <Trans>They, their conversations, notes and files are deleted for good. This cannot be undone.</Trans>
      ),
      confirm: <Trans>Delete</Trans>,
      run: () =>
        remove.mutate(selection.chosen, {
          onSuccess: (r) => {
            const deleted = r.deleted
            toast(t`${deleted} deleted`)
            setFailed(r.failed)
            if (r.failed.length === 0) selection.stop()
          },
          onError: (e) => toast(errorText(e)),
        }),
    })
  useHotkeys({ [SHORTCUTS.deleteForever]: ask, Escape: selection.stop })
  return (
    <div className="flex items-center gap-2">
      <span className="me-2 text-sm font-medium">
        <Trans>{n} selected</Trans>
      </span>
      <Button variant="destructive" disabled={n === 0 || remove.isPending} onClick={ask}>
        <Trash2Icon data-icon="inline-start" />
        <Trans>Delete</Trans>
      </Button>
      <IconButton label={t`Clear the selection`} size="icon" onClick={selection.stop}>
        <XIcon />
      </IconButton>
      {dialog}
      {failed.length > 0 && (
        <PanelDialog title={<Trans>{failed.length} could not be deleted</Trans>} onClose={() => setFailed([])}>
          <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto text-sm">
            {failed.map((f) => {
              const person = people.find((c) => c.id === f.id)
              return (
                <li key={f.id} className="flex flex-col">
                  <span className="font-medium">{person ? name(person) : f.id}</span>
                  <span className="text-muted-foreground">{f.detail ?? f.code}</span>
                </li>
              )
            })}
          </ul>
          <DialogFooter>
            <Button onClick={() => setFailed([])}>
              <Trans>Close</Trans>
            </Button>
          </DialogFooter>
        </PanelDialog>
      )}
    </div>
  )
}
