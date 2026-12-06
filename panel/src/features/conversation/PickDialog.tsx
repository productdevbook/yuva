import { Trans, useLingui } from "@lingui/react/macro"

import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { useCurrent } from "@/features/conversation/current"
import type { Pick } from "@/features/conversation/open"
import { byKeywords } from "@/lib/highlight"
import type { FeedbackProgress } from "@/lib/api"
import { PRIORITIES, useEnumText } from "@/lib/enums"
import { useInboxes, useLabels } from "@/lib/workspace"

const PROGRESS: FeedbackProgress[] = ["planned", "in_progress", "done", "wont_do"]

type Choice = { id: string; label: string; on?: boolean; run: () => void }

function useChoices(pick: Pick): { title: string; choices: Choice[]; several?: boolean } {
  const { t } = useLingui()
  const text = useEnumText()
  const { c, changes } = useCurrent()
  const labels = useLabels().data ?? []
  const inboxes = useInboxes().data ?? []
  const progress = c.feedback?.progress
  switch (pick) {
    case "labels":
      return {
        title: t`Labels`,
        several: true,
        choices: labels.map((l) => {
          const on = c.labels.includes(l.id)
          const next = on ? c.labels.filter((id) => id !== l.id) : [...c.labels, l.id]
          return { id: l.id, label: l.name, on, run: () => changes.update({ labels: next }) }
        }),
      }
    case "priority":
      return {
        title: t`Priority`,
        choices: PRIORITIES.map((p) => ({
          id: p,
          label: text.priority[p],
          on: c.priority === p,
          run: () => changes.update({ priority: p }),
        })),
      }
    case "progress":
      return {
        title: t`Progress`,
        choices: [
          ...PROGRESS.map((p) => ({
            id: p,
            label: text.progress[p],
            on: progress === p,
            run: () => changes.update({ feedback_progress: p }),
          })),
          ...(progress
            ? [{ id: "none", label: t`Clear`, run: () => changes.update({ feedback_progress: null }) }]
            : []),
        ],
      }
    case "move":
      return {
        title: t`Move to inbox`,
        choices: inboxes
          .filter((i) => i.id !== c.inbox_id && i.purpose === c.inbox_purpose)
          .map((i) => ({ id: i.id, label: i.name, run: () => changes.move(i.id) })),
      }
  }
}

export function PickDialog({ pick, onClose }: { pick: Pick; onClose: () => void }) {
  const { title, choices, several } = useChoices(pick)
  return (
    <CommandDialog open onOpenChange={(open) => !open && onClose()} title={title} description={title}>
      <Command filter={byKeywords} loop>
        <CommandInput placeholder={title} />
        <CommandList>
          <CommandEmpty>
            {pick === "labels" && choices.length === 0 ? (
              <Trans>No labels yet. Add them in settings.</Trans>
            ) : (
              <Trans>Nothing found</Trans>
            )}
          </CommandEmpty>
          <CommandGroup>
            {choices.map((x) => (
              <CommandItem
                key={x.id}
                value={x.id}
                keywords={[x.label]}
                data-checked={!!x.on}
                onSelect={() => {
                  x.run()
                  if (!several) onClose()
                }}
              >
                <span className="truncate">{x.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
