import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { Spinner } from "@/components/ui/spinner"
import { useLinkIncident, useOpenIncidents, type OpenIncident } from "@/features/linking/queries"
import { byKeywords } from "@/lib/highlight"
import { toast } from "@/lib/toast"

export function IncidentDialog({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone?: () => void }) {
  const { t } = useLingui()
  const open = useOpenIncidents()
  const link = useLinkIncident()
  const many = ids.length > 1
  const pages = [...new Map(open.items.map((x) => [x.page.id, x.page])).values()]
  const pick = (x: OpenIncident) =>
    link.mutate(
      { ...x, ids },
      {
        onSuccess: () => {
          const { title } = x.incident
          toast(many ? t`Linked the selected conversations to ${title}` : t`Linked to ${title}`)
          onDone?.()
          onClose()
        },
      }
    )
  return (
    <CommandDialog
      open
      onOpenChange={(o) => !o && !link.isPending && onClose()}
      title={t`Link to an incident`}
      description={t`Pick an open incident or maintenance`}
    >
      <Command filter={byKeywords} loop>
        <CommandInput placeholder={t`Search incidents`} />
        <ErrorAlert error={link.error ?? open.error} />
        <CommandList>
          <CommandEmpty>
            {open.pending ? (
              <Spinner className="mx-auto" />
            ) : open.pages === 0 ? (
              <Trans>No status page yet. Create one under Status first.</Trans>
            ) : open.items.length === 0 ? (
              <Trans>No incident or maintenance is open on any status page.</Trans>
            ) : (
              <Trans>No incident matches.</Trans>
            )}
          </CommandEmpty>
          {pages.map((page) => (
            <CommandGroup key={page.id} heading={page.name}>
              {open.items
                .filter((x) => x.page.id === page.id)
                .map((x) => (
                  <CommandItem
                    key={x.incident.id}
                    value={x.incident.id}
                    keywords={[x.incident.title]}
                    disabled={link.isPending}
                    onSelect={() => pick(x)}
                  >
                    <span className="truncate">{x.incident.title}</span>
                  </CommandItem>
                ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
