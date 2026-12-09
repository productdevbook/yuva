import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useInfiniteQuery, useMutation } from "@tanstack/react-query"
import { DownloadIcon, KeyRoundIcon, SettingsIcon, TerminalIcon } from "lucide-react"
import { useState } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { PersonAvatar } from "@/components/PersonAvatar"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/SettingsCard"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { AUDIT_GROUPS, useAuditSentence, type AuditGroup } from "@/features/settings/workspace/auditSentence"
import { useAddress } from "@/hooks/use-address"
import { api, unwrap, type AuditEntry } from "@/lib/api"
import { formatDateTime, useDayLabel } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useMembers } from "@/lib/workspace"
import { ErrorAlert } from "@/components/ErrorAlert"
import { saveDownload } from "@/lib/download"

const ALL = "all"

function dayStart(day: string, plusDays = 0) {
  const d = new Date(`${day}T00:00:00`)
  d.setDate(d.getDate() + plusDays)
  return d.toISOString()
}

function Actor({ kind, name }: { kind: AuditEntry["actor"]["kind"]; name: string }) {
  const Icon =
    kind === "system" ? SettingsIcon : kind === "operator" ? TerminalIcon : kind === "api_key" ? KeyRoundIcon : null
  return Icon ? (
    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
      <Icon className="size-3.5" />
    </span>
  ) : (
    <PersonAvatar name={name} size="sm" />
  )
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

function Labelled({ text, children }: { text: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[13px] font-medium">
      {text}
      {children}
    </label>
  )
}

export function AuditLogPage() {
  const { t, i18n } = useLingui()
  const { isOwner, workspaceId: ws } = useSession()
  const sentence = useAuditSentence()
  const actorName = useActorName()
  const day = useDayLabel()
  const members = useMembers().data ?? []
  const { params, set } = useAddress()
  const [open, setOpen] = useState("")
  const actor = params.get("who") ?? ALL
  const group = params.get("what") ?? ALL
  const from = params.get("from") ?? ""
  const to = params.get("to") ?? ""
  const [kind, id] = actor.split(":")
  const filters = {
    ...(kind === "member" ? { actor_id: id } : {}),
    ...(kind === "kind" ? { actor_kind: id as AuditEntry["actor"]["kind"] } : {}),
    ...(group in AUDIT_GROUPS ? { action: AUDIT_GROUPS[group as AuditGroup] } : {}),
    ...(from ? { since: dayStart(from) } : {}),
    ...(to ? { until: dayStart(to, 1) } : {}),
  }
  const list = useInfiniteQuery({
    queryKey: keys.auditLog(ws, [actor, group, from, to].join("|")),
    queryFn: ({ pageParam }) =>
      unwrap(api.GET("/v1/audit-log", { params: { query: { cursor: pageParam, limit: 50, ...filters } } })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    enabled: isOwner,
  })
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  const time = new Intl.DateTimeFormat(i18n.locale, { timeStyle: "short" })
  const retention = list.data?.pages[0]?.retention_days
  const exporting = useMutation({
    mutationFn: () =>
      saveDownload(api.GET("/v1/audit-log/export", { params: { query: filters }, parseAs: "blob" }), "audit-log.csv"),
  })
  return (
    <SettingsPage
      part="audit-log"
      intro={<Trans>Who changed what and when in members, keys, webhooks and other sensitive settings.</Trans>}
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1.4fr_auto_auto]">
        <Labelled text={<Trans>Who</Trans>}>
          <PickSelect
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
        </Labelled>
        <Labelled text={<Trans>What</Trans>}>
          <PickSelect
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
        </Labelled>
        <Labelled text={<Trans>From</Trans>}>
          <Input type="date" value={from} max={to || undefined} onChange={(e) => set({ from: e.target.value })} />
        </Labelled>
        <Labelled text={<Trans>To</Trans>}>
          <Input type="date" value={to} min={from || undefined} onChange={(e) => set({ to: e.target.value })} />
        </Labelled>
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
            <Card
              rows={
                <div role="list" aria-label={t`Audit log`}>
                  <div className="flex min-h-10 items-center gap-3 px-4 py-1.5 text-[13px] text-muted-foreground sm:px-[18px]">
                    <p className="flex-1">
                      <Plural value={items.length} one="# entry shown" other="# entries shown" />
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="max-sm:h-10"
                      disabled={exporting.isPending}
                      onClick={() => exporting.mutate()}
                    >
                      <DownloadIcon data-icon="inline-start" />
                      <Trans>Export all matches (CSV)</Trans>
                    </Button>
                  </div>
                  {items.map((e, i) => {
                    const head = i === 0 || day(items[i - 1].created_at) !== day(e.created_at)
                    const who = actorName(e.actor)
                    return (
                      <div key={e.id} role="listitem">
                        {head && (
                          <p className="border-t bg-band px-4 py-1 text-xs font-medium text-muted-foreground sm:px-[18px]">
                            {day(e.created_at)}
                          </p>
                        )}
                        <button
                          type="button"
                          aria-expanded={open === e.id}
                          className="flex w-full items-start gap-3 border-t px-4 py-2.5 text-start outline-none hover:bg-muted/60 focus-visible:bg-muted sm:px-[18px]"
                          onClick={() => setOpen(open === e.id ? "" : e.id)}
                        >
                          <Actor kind={e.actor.kind} name={who} />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-sm font-medium">{who}</span>
                            <span className={cn("text-[13px] text-muted-foreground", open !== e.id && "line-clamp-2")}>
                              {sentence(e)}
                            </span>
                          </span>
                          <time
                            dateTime={e.created_at}
                            title={formatDateTime(e.created_at, i18n.locale)}
                            className="shrink-0 text-[13px] text-muted-foreground tabular-nums"
                          >
                            {time.format(new Date(e.created_at))}
                          </time>
                        </button>
                      </div>
                    )
                  })}
                </div>
              }
              foot={
                <>
                  <p>
                    <Trans>Only owners see it; entries cannot be changed. Click a long line to open it.</Trans>{" "}
                    {retention !== undefined && (
                      <Plural
                        value={retention}
                        one="Entries are kept for # day."
                        other="Entries are kept for # days."
                      />
                    )}{" "}
                    <Trans>The export holds every entry that matches the filters and is itself logged.</Trans>
                  </p>
                  <ErrorAlert error={exporting.error} />
                  {list.hasNextPage && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={list.isFetchingNextPage}
                      onClick={() => void list.fetchNextPage()}
                    >
                      <Trans>Load more</Trans>
                    </Button>
                  )}
                </>
              }
            />
          )
        }
      </Loaded>
    </SettingsPage>
  )
}
