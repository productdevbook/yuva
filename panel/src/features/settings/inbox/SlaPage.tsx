import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SelectList } from "@/components/SelectList"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PolicyDialog } from "@/features/settings/inbox/PolicyDialog"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { RowMenu, useMoveActions } from "@/features/settings/RowMenu"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type SlaPolicy } from "@/lib/api"
import { formatDuration } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useSlaPolicies } from "@/lib/workspace"

const LIMIT = 100

function usePolicyText() {
  const { t, i18n } = useLingui()
  const length = (minutes: number) => formatDuration(minutes * 60, i18n.locale)
  return (p: SlaPolicy) => {
    const first = p.first_reply_minutes !== undefined && length(p.first_reply_minutes)
    const next = p.next_reply_minutes !== undefined && length(p.next_reply_minutes)
    const resolution = p.resolution_minutes !== undefined && length(p.resolution_minutes)
    return [
      first && t`First reply ${first}`,
      next && t`Next reply ${next}`,
      resolution && t`Resolution ${resolution}`,
      p.inbox_ids.length + p.channel_kinds.length + p.label_ids.length + p.priorities.length === 0 &&
        t`Every conversation`,
    ]
      .filter(Boolean)
      .join(" · ")
  }
}

export function SlaPage() {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const policies = useSlaPolicies()
  const text = usePolicyText()
  const moves = useMoveActions()
  const [editing, setEditing] = useState<SlaPolicy | "new" | null>(null)
  const remove = useChange(
    (slaPolicyId: string) =>
      unwrap(api.DELETE("/v1/sla-policies/{slaPolicyId}", { params: { path: { slaPolicyId } } })),
    keys.slaPolicies(ws),
    keys.conversationLists(ws)
  )
  const order = useMutation({
    mutationFn: (ids: string[]) => unwrap(api.PUT("/v1/sla-policies/order", { body: { ids } })),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.slaPolicies(ws) }),
  })
  const removal: Removal = {
    description: (
      <Trans>Conversations that follow them lose their SLA unless another policy matches. This cannot be undone.</Trans>
    ),
    run: remove.mutateAsync,
  }
  const add = (policies.data?.length ?? 0) < LIMIT && (
    <Button onClick={() => setEditing("new")}>
      <Trans>New policy</Trans>
    </Button>
  )
  return (
    <SettingsPage part="sla" list actions={!!policies.data?.length && add}>
      <Loaded
        query={policies}
        empty={<Trans>A policy sets how fast the team replies to and resolves the conversations it matches.</Trans>}
        action={add}
      >
        {(data) => {
          const rows = data.toSorted((a, b) => a.position - b.position)
          return (
            <>
              <p className="text-sm text-muted-foreground">
                <Trans>
                  The first policy that matches a conversation applies, so keep the most specific ones on top.
                </Trans>
              </p>
              <SelectList
                label={t`Reply times`}
                onOpen={(id) => setEditing(rows.find((p) => p.id === id) ?? null)}
                rows={rows.map((p) => ({
                  id: p.id,
                  name: p.name,
                  text: text(p),
                  end: (
                    <>
                      {!p.enabled && (
                        <Badge variant="secondary">
                          <Trans>Off</Trans>
                        </Badge>
                      )}
                      <RowMenu
                        name={p.name}
                        actions={moves(
                          rows.map((x) => x.id),
                          p.id,
                          order.mutate,
                          order.isPending
                        )}
                      />
                    </>
                  ),
                }))}
                remove={removal}
              />
            </>
          )
        }}
      </Loaded>
      <ErrorAlert error={order.error} />
      {editing && (
        <PolicyDialog
          policy={editing === "new" ? undefined : editing}
          remove={removal}
          onClose={() => setEditing(null)}
        />
      )}
    </SettingsPage>
  )
}
