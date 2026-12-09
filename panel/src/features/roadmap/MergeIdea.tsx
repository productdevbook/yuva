import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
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
import { useMergeIdea } from "@/features/discussions/queries"
import { useDebounced } from "@/hooks/use-debounced"
import { api, unwrap, type Discussion } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useEnumText } from "@/lib/enums"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

export function MergeIdea({
  idea,
  onClose,
  onMerged,
}: {
  idea: Discussion
  onClose: () => void
  onMerged: (target: Discussion) => void
}) {
  const { t } = useLingui()
  const text = useEnumText()
  const { workspaceId: ws } = useSession()
  const [q, setQ] = useState("")
  const needle = useDebounced(q.trim(), 250)
  const [confirm, dialog] = useConfirm()
  const merge = useMergeIdea(idea.id)
  const found = useQuery({
    queryKey: keys.roadmapIdeas(ws, { board_id: idea.board_id ?? "", state: "published", q: needle }),
    queryFn: () =>
      unwrap(
        api.GET("/v1/discussions", {
          params: {
            query: {
              kind: "idea",
              board_id: idea.board_id,
              state: "published",
              sort: "votes",
              q: needle || undefined,
              limit: 20,
            },
          },
        })
      ).then((r) => r.items.filter((x) => x.id !== idea.id && !x.merged_into_id)),
    enabled: !!idea.board_id,
    placeholderData: (old) => old,
  })
  const from = idea.title
  return (
    <>
      <CommandDialog
        open
        onOpenChange={(o) => !o && !merge.isPending && onClose()}
        title={t`Merge into another idea`}
        description={t`Pick the idea that stays. Votes, linked feedback and comments move to it.`}
      >
        <Command shouldFilter={false} loop>
          <CommandInput value={q} onValueChange={setQ} placeholder={t`Search ideas`} />
          <ErrorAlert error={merge.error ?? found.error} />
          <CommandList>
            <CommandEmpty>
              {found.isPending ? <Spinner className="mx-auto" /> : <Trans>No idea matches.</Trans>}
            </CommandEmpty>
            {(found.data ?? []).map((target) => (
              <CommandItem
                key={target.id}
                value={target.id}
                disabled={merge.isPending}
                onSelect={() =>
                  confirm({
                    title: (
                      <Trans>
                        Merge “{from}” into “{target.title}”?
                      </Trans>
                    ),
                    description: (
                      <Trans>
                        The idea is hidden and locked, and its readers see a note that points to the other one. This
                        cannot be undone.
                      </Trans>
                    ),
                    confirm: <Trans>Merge</Trans>,
                    run: () =>
                      merge.mutate(target.id, {
                        onSuccess: (merged) => {
                          toast(t`Merged`)
                          onMerged(merged)
                        },
                      }),
                  })
                }
              >
                <span className="truncate">{target.title}</span>
                {target.stage && <CommandShortcut>{text.stage[target.stage]}</CommandShortcut>}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </CommandDialog>
      {dialog}
    </>
  )
}
