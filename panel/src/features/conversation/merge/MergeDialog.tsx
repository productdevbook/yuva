import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { mergedHere } from "@/features/conversation/merge/mergedHere"
import { refusalOf, useRefusalText } from "@/features/conversation/merge/refusal"
import { inboxHref } from "@/features/inbox/address"
import { useConversations } from "@/features/inbox/queries"
import { useQueryString } from "@/hooks/use-query"
import { api, ApiError, unwrap, type Conversation } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatShort } from "@/lib/format"
import { applyEvent } from "@/lib/live"
import { toast } from "@/lib/toast"
import { useLiveContext } from "@/lib/workspace"

const byActivity = (a: Conversation, b: Conversation) => b.last_activity_at.localeCompare(a.last_activity_at)

function useMerge(onMerged: (target: Conversation, count: number) => void) {
  const qc = useQueryClient()
  const live = useLiveContext()
  return useMutation({
    mutationFn: ({ target, sources }: { target: string; sources: Conversation[] }) =>
      unwrap(
        api.POST("/v1/conversations/{conversationId}/merge", {
          params: { path: { conversationId: target } },
          body: { source_ids: sources.map((s) => s.id) },
        })
      ),
    onSuccess: (data, { sources }) => {
      onMerged(data, sources.length)
      applyEvent(qc, live, { type: "conversation.updated", data })
      for (const s of sources) mergedHere.add(s.id)
      setTimeout(() => sources.forEach((s) => mergedHere.delete(s.id)), 2000)
      for (const s of sources)
        applyEvent(qc, live, {
          type: "conversation.deleted",
          data: { id: s.id, inbox_id: s.inbox_id, contact_id: s.contact_id, merged_into_id: data.id },
        })
    },
  })
}

export function MergeDialog({
  chosen,
  onClose,
  onDone,
}: {
  chosen: Conversation[]
  onClose: () => void
  onDone?: () => void
}) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const refusalText = useRefusalText()
  const { navigate } = useRouter()
  const search = useQueryString()
  const first = chosen[0]
  const refused = refusalOf(chosen)
  const found = useConversations({ contact_id: first.contact_id, inbox_id: first.inbox_id }, !refused)
  const one = chosen.length === 1
  const others = (found.data?.pages.flatMap((p) => p.items) ?? []).filter(
    (o) => !chosen.some((x) => x.id === o.id) && !refusalOf([first, o])
  )
  const candidates = [...(one ? [] : chosen), ...others].toSorted(byActivity)
  const [picked, setPicked] = useState<string>()
  const target = picked ?? (one ? candidates[0]?.id : chosen.toSorted(byActivity)[0]?.id)
  const sources = chosen.filter((x) => x.id !== target)
  const merge = useMerge((c, count) => {
    const subject = c.subject || t`No subject`
    toast(count === 1 ? t`Merged into “${subject}”` : t`Merged ${count} conversations into “${subject}”`)
    navigate(inboxHref(search, {}, c.id))
    onDone?.()
  })
  const error = merge.error instanceof ApiError ? (refusalText(merge.error.code) ?? merge.error) : merge.error
  const ready = !refused && !!target && sources.length > 0 && !merge.isPending
  const meta = (c: Conversation) =>
    [
      chosen.some((x) => x.id === c.id) && (one ? t`this conversation` : t`selected`),
      text.statusOf(c.status),
      formatShort(c.last_activity_at, i18n.locale),
    ]
      .filter(Boolean)
      .join(" · ")
  return (
    <PanelDialog
      title={one ? <Trans>Merge into another conversation</Trans> : <Trans>Merge {chosen.length} conversations</Trans>}
      description={
        <Trans>
          Messages, notes, files and labels move into the conversation you keep; the others are deleted and their links
          lead to it. This cannot be undone.
        </Trans>
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) merge.mutate({ target, sources })
        }}
      >
        {refused ? (
          <ErrorAlert error={refusalText(refused)} />
        ) : found.isPending ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            <Trans>
              This contact has no other conversation in this inbox and channel. Move a conversation here first to merge
              it.
            </Trans>
          </p>
        ) : (
          <RadioGroup
            aria-label={t`Conversation to keep`}
            value={target}
            onValueChange={(v) => setPicked(v as string)}
            className="max-h-72 gap-3 overflow-y-auto p-0.5"
          >
            {candidates.map((c) => (
              <div key={c.id} className="flex items-start gap-2.5">
                <RadioGroupItem id={`merge-${c.id}`} value={c.id} className="mt-0.5" />
                <Label htmlFor={`merge-${c.id}`} className="flex min-w-0 flex-col items-start gap-0 font-normal">
                  <span className="max-w-full truncate" dir="auto">
                    {c.subject || t`No subject`}
                  </span>
                  <span className="text-xs text-muted-foreground">{meta(c)}</span>
                </Label>
              </div>
            ))}
          </RadioGroup>
        )}
        <ErrorAlert error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button type="submit" disabled={!ready}>
            <Trans>Merge</Trans>
          </Button>
        </DialogFooter>
      </form>
    </PanelDialog>
  )
}
