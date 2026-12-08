import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command"
import { Spinner } from "@/components/ui/spinner"
import { useIdeas, useLinkIdea } from "@/features/linking/queries"
import { useDebounced } from "@/hooks/use-debounced"
import { useEnumText } from "@/lib/enums"
import { toast } from "@/lib/toast"

export function LinkIdea({ id, inboxId, onClose }: { id: string; inboxId: string; onClose: () => void }) {
  const { t } = useLingui()
  const text = useEnumText()
  const [q, setQ] = useState("")
  const { ideas, pending, error } = useIdeas(inboxId, useDebounced(q, 250))
  const link = useLinkIdea({ id })
  return (
    <CommandDialog
      open
      onOpenChange={(o) => !o && !link.isPending && onClose()}
      title={t`Link to an idea`}
      description={t`Pick an idea of this board`}
    >
      <Command shouldFilter={false} loop>
        <CommandInput value={q} onValueChange={setQ} placeholder={t`Search ideas`} />
        <ErrorAlert error={link.error ?? error} />
        <CommandList>
          <CommandEmpty>{pending ? <Spinner className="mx-auto" /> : <Trans>No idea matches.</Trans>}</CommandEmpty>
          {ideas.map(({ id: ideaId, title, stage }) => (
            <CommandItem
              key={ideaId}
              value={ideaId}
              disabled={link.isPending}
              onSelect={() =>
                link.mutate(ideaId, {
                  onSuccess: () => {
                    toast(t`Linked to ${title}`)
                    onClose()
                  },
                })
              }
            >
              <span className="truncate">{title}</span>
              {stage && <CommandShortcut>{text.stage[stage]}</CommandShortcut>}
            </CommandItem>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
