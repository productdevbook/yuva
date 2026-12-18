import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { useOfferedDesigns, type DesignPick } from "@/features/conversation/design"
import { useDebounced } from "@/hooks/use-debounced"
import { useSession } from "@/lib/session"

export function DesignMenu({ inboxId, onPick }: { inboxId: string; onPick: (d: DesignPick) => void }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const [text, setText] = useState("")
  const query = useDebounced(text.trim(), 250)
  const list = useOfferedDesigns(inboxId, query, true)
  return (
    <Command shouldFilter={false} loop>
      <CommandInput
        value={text}
        onValueChange={setText}
        placeholder={t`Search designs`}
        aria-label={t`Search designs`}
      />
      <CommandList>
        <ErrorAlert error={list.error} />
        <CommandEmpty>
          {list.isPending ? (
            <Trans>Loading…</Trans>
          ) : query ? (
            <Trans>No design matches.</Trans>
          ) : (
            <span className="flex flex-col gap-2">
              <Trans>No designs are offered in conversations yet. Owners and admins offer one in the designer.</Trans>
              {canManage && (
                <Link to="/broadcasts/designs" className="underline underline-offset-4">
                  <Trans>Open the designs</Trans>
                </Link>
              )}
            </span>
          )}
        </CommandEmpty>
        {(list.data ?? []).map((d) => (
          <CommandItem key={d.id} value={d.id} onSelect={() => onPick({ id: d.id, name: d.name })}>
            <span className="truncate">{d.name}</span>
          </CommandItem>
        ))}
      </CommandList>
    </Command>
  )
}
