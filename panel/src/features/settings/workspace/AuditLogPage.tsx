import { Trans, useLingui } from "@lingui/react/macro"
import { useInfiniteQuery } from "@tanstack/react-query"
import { useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { PickSelect } from "@/components/PickSelect"
import { SelectList } from "@/components/SelectList"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { AUDIT_GROUPS, useAuditSentence, type AuditGroup } from "@/features/settings/workspace/auditSentence"
import { useAddress } from "@/hooks/use-address"
import { api, unwrap, type AuditEntry } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useMembers } from "@/lib/workspace"

const ALL = "all"

function dayStart(day: string, plusDays = 0) {
  const d = new Date(`${day}T00:00:00`)
  d.setDate(d.getDate() + plusDays)
  return d.toISOString()
}

function useActorName() {
  const { t } = useLingui()
  return ({ kind, name, via }: AuditEntry["actor"]) => {
    if (kind === "system") return t`System`
    if (kind === "operator") return t`Operator`
    const app = via ?? ""
    const how = kind === "api_key" ? t`API key` : kind === "oauth_grant" && app ? t`via ${app}` : ""
    return [name || kind, how].filter(Boolean).join(" · ")
  }
}

export function AuditLogPage() {
  const { t, i18n } = useLingui()
  const { isOwner, workspaceId: ws } = useSession()
  const sentence = useAuditSentence()
  const actorName = useActorName()
  const members = useMembers().data ?? []
  const { params, set } = useAddress()
  const [open, setOpen] = useState("")
  const actor = params.get("who") ?? ALL
  const group = params.get("what") ?? ALL
  const from = params.get("from") ?? ""
  const to = params.get("to") ?? ""
  const list = useInfiniteQuery({
    queryKey: keys.auditLog(ws, [actor, group, from, to].join("|")),
    queryFn: ({ pageParam }) => {
      const [kind, id] = actor.split(":")
      return unwrap(
        api.GET("/v1/audit-log", {
          params: {
            query: {
              cursor: pageParam,
              limit: 50,
              ...(kind === "member" ? { actor_id: id } : {}),
              ...(kind === "kind" ? { actor_kind: id as AuditEntry["actor"]["kind"] } : {}),
              ...(group in AUDIT_GROUPS ? { action: AUDIT_GROUPS[group as AuditGroup] } : {}),
              ...(from ? { since: dayStart(from) } : {}),
              ...(to ? { until: dayStart(to, 1) } : {}),
            },
          },
        })
      )
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    enabled: isOwner,
  })
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <SettingsPage part="audit-log" list>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <PickSelect
          label={t`Who`}
          value={actor}
          options={[
            [ALL, t`Everyone`],
            ...members.map((m): [string, string] => [`member:${m.id}`, m.name || m.email]),
            ["kind:api_key", t`API keys`],
            ["kind:oauth_grant", t`Connected apps`],
            ["kind:operator", t`Operator`],
            ["kind:system", t`System`],
          ]}
          onChange={(who) => set({ who: who === ALL ? "" : who })}
        />
        <PickSelect
          label={t`What`}
          value={group}
          options={[
            [ALL, t`Everything`],
            ["people", t`Members and invitations`],
            ["access", t`Keys and connected apps`],
            ["signin", t`Sign-in and integrations`],
            ["webhooks", t`Webhooks`],
            ["mail", t`Channels and inboxes`],
            ["data", t`Contacts and exports`],
            ["workspace", t`Workspace and broadcasts`],
          ]}
          onChange={(what) => set({ what: what === ALL ? "" : what })}
        />
        <Input
          type="date"
          aria-label={t`From`}
          value={from}
          max={to || undefined}
          onChange={(e) => set({ from: e.target.value })}
        />
        <Input
          type="date"
          aria-label={t`To`}
          value={to}
          min={from || undefined}
          onChange={(e) => set({ to: e.target.value })}
        />
      </div>
      <Loaded query={list}>
        {() =>
          items.length === 0 ? (
            <EmptyPage
              title={
                params.size > 0 ? (
                  <Trans>No entry matches these filters.</Trans>
                ) : (
                  <Trans>Changes to members, keys, webhooks and other sensitive settings show up here.</Trans>
                )
              }
            />
          ) : (
            <SelectList
              label={t`Audit log`}
              onOpen={(id) => setOpen(open === id ? "" : id)}
              rows={items.map((e) => ({
                id: e.id,
                name: actorName(e.actor),
                text: <span className={open === e.id ? "whitespace-normal" : undefined}>{sentence(e)}</span>,
                end: (
                  <time dateTime={e.created_at} className="shrink-0 text-muted-foreground">
                    {formatDateTime(e.created_at, i18n.locale)}
                  </time>
                ),
              }))}
            />
          )
        }
      </Loaded>
      {list.hasNextPage && (
        <Button
          variant="outline"
          className="self-start"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          <Trans>Load more</Trans>
        </Button>
      )}
    </SettingsPage>
  )
}
