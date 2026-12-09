import { Trans, useLingui } from "@lingui/react/macro"
import { MessageSquareIcon } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LabelPill } from "@/components/LabelPill"
import { PickSelect } from "@/components/PickSelect"
import { CardPreview } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { useNow } from "@/hooks/use-now"
import { api, unwrap, type Macro } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatSpan } from "@/lib/format"
import { useSession } from "@/lib/session"
import { useLabels } from "@/lib/workspace"

function useRecent(macro: Macro) {
  const { workspaceId: ws } = useSession()
  const inbox = macro.inbox_ids.length === 1 ? macro.inbox_ids[0] : undefined
  return useQuery({
    queryKey: ["ws", ws, "macro-preview-conversations", inbox],
    queryFn: () =>
      unwrap(api.GET("/v1/conversations", { params: { query: { inbox_id: inbox, limit: 10 } } })).then((r) =>
        r.items.filter((c) => macro.inbox_ids.length === 0 || macro.inbox_ids.includes(c.inbox_id))
      ),
    staleTime: 60_000,
  })
}

export function MacroPreview({ macro }: { macro: Macro }) {
  const { t, i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const text = useEnumText()
  const labels = useLabels().data ?? []
  const recent = useRecent(macro)
  const [picked, setPicked] = useState<string>()
  const now = useNow(60_000)
  const rows = recent.data ?? []
  const conversation = rows.find((c) => c.id === picked) ?? rows[0]
  const preview = useQuery({
    queryKey: ["ws", ws, "macro-preview", macro.id, macro.updated_at, conversation?.id],
    queryFn: () =>
      unwrap(
        api.POST("/v1/macros/{macroId}/preview", {
          params: { path: { macroId: macro.id } },
          body: { conversation_id: conversation?.id ?? "" },
        })
      ),
    enabled: !!conversation,
    staleTime: 60_000,
  })
  if (recent.isSuccess && rows.length === 0) return null
  const changes = preview.data?.changes
  const labelIds = changes?.labels ?? conversation?.labels ?? []
  const status = changes?.status ?? conversation?.status
  const priority = changes?.priority ?? conversation?.priority
  const snooze = changes?.snooze_until && formatSpan((Date.parse(changes.snooze_until) - now) / 1000, i18n.locale)
  return (
    <CardPreview icon={<MessageSquareIcon />} label={<Trans>How a conversation looks after sending with it</Trans>}>
      <div className="flex flex-col gap-3">
        {rows.length > 1 && (
          <div className="max-w-sm">
            <PickSelect
              label={t`Conversation to try it on`}
              value={conversation?.id ?? ""}
              options={rows.map((c) => [c.id, c.subject || c.contact.name] as [string, string])}
              onChange={setPicked}
            />
          </div>
        )}
        {preview.error ? (
          <ErrorAlert error={preview.error} />
        ) : !conversation || !preview.data ? (
          <Skeleton className="h-32 w-full rounded-lg" />
        ) : (
          <div className="flex flex-col rounded-lg border bg-card text-sm">
            <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
              <span className="min-w-0 flex-1 truncate font-medium" dir="auto">
                {conversation.subject || conversation.contact.name}
              </span>
              {labelIds
                .map((id) => labels.find((l) => l.id === id))
                .filter((l) => l !== undefined)
                .map((l) => (
                  <LabelPill key={l.id} name={l.name} color={l.color} />
                ))}
              {status && <Badge variant="outline">{snooze ? t`Snoozed for ${snooze}` : text.status[status]}</Badge>}
              {priority && <Badge variant="outline">{text.priority[priority]}</Badge>}
            </div>
            <div className="flex flex-col gap-3 px-3 py-3">
              {conversation.last_message && !conversation.last_message.redacted && (
                <div className="flex flex-col">
                  <span className="text-[13px] font-medium">{conversation.contact.name}</span>
                  <p className="text-muted-foreground" dir="auto">
                    {conversation.last_message.text}
                  </p>
                </div>
              )}
              {preview.data.body && (
                <div className="flex flex-col">
                  <span className="text-[13px] font-medium">
                    <Trans>You</Trans>
                  </span>
                  <p className="whitespace-pre-wrap" dir="auto">
                    {preview.data.body}
                  </p>
                </div>
              )}
              {preview.data.skipped.includes("assignee") && (
                <p className="text-[13px] text-warn">
                  <Trans>The assignee is left out: they cannot see this conversation's inbox.</Trans>
                </p>
              )}
            </div>
          </div>
        )}
        <p className="text-[13px] text-muted-foreground">
          <Trans>Nothing is sent or changed; this only shows what the macro would do.</Trans>
        </p>
      </div>
    </CardPreview>
  )
}
