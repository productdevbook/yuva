import { Trans, useLingui } from "@lingui/react/macro"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { ChevronRightIcon, RefreshCwIcon } from "lucide-react"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/SettingsCard"
import { Dot, Segments } from "@/components/SettingsBlocks"
import { useRefreshLog } from "@/features/settings/connections/webhookQueries"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type WebhookAttempt, type WebhookDeliveryState, type WebhookEndpoint } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useEnumText } from "@/lib/enums"
import { formatDateTime, formatMs } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

type State = WebhookDeliveryState | "all"

function Attempt({ a }: { a: WebhookAttempt }) {
  const { i18n } = useLingui()
  return (
    <li className="flex flex-col gap-1 border-b py-2.5 last:border-b-0">
      <span className="flex flex-wrap gap-x-3 text-muted-foreground tabular-nums">
        <span className={a.success ? "text-good" : "text-late"}>{a.status_code ?? <Trans>no answer</Trans>}</span>
        {formatMs(a.latency_ms, i18n.locale)}
        <time dateTime={a.attempted_at}>{formatDateTime(a.attempted_at, i18n.locale)}</time>
        {a.manual && <Trans>manual</Trans>}
      </span>
      {a.error && <span className="wrap-anywhere text-late">{a.error}</span>}
      {a.response_body && <span className="line-clamp-4 wrap-anywhere text-muted-foreground">{a.response_body}</span>}
    </li>
  )
}

function DeliveryDetail({ endpoint, deliveryId }: { endpoint: string; deliveryId: string }) {
  const { t, i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const refresh = useRefreshLog(endpoint)
  const path = { params: { path: { webhookId: endpoint, deliveryId } } }
  const delivery = useQuery({
    queryKey: keys.webhookDelivery(ws, endpoint, deliveryId),
    queryFn: () => unwrap(api.GET("/v1/webhooks/{webhookId}/deliveries/{deliveryId}", path)),
  })
  const redeliver = useChange(() =>
    unwrap(api.POST("/v1/webhooks/{webhookId}/deliveries/{deliveryId}/redeliver", path))
  )
  return (
    <div className="flex flex-col gap-3 px-4 pb-3.5 sm:px-[18px]">
      <Loaded query={delivery}>
        {(row) => {
          const next = row.state === "pending" && row.next_attempt_at
          const last = row.attempt_log[row.attempt_log.length - 1]
          return (
            <>
              <Facts
                rows={[
                  ["webhook-id", row.message_id],
                  [t`Created`, formatDateTime(row.created_at, i18n.locale)],
                  ...(next ? [[t`Next attempt`, formatDateTime(next, i18n.locale)] as [string, string]] : []),
                ]}
              />
              <div className="grid gap-3 md:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-xs text-muted-foreground">
                    <Trans>Request body</Trans>
                  </p>
                  <pre className="max-h-64 overflow-auto rounded-md border bg-band p-2.5 font-mono text-xs">
                    {JSON.stringify(row.payload, null, 2)}
                  </pre>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-xs text-muted-foreground">
                    <Trans>Last response</Trans>
                    {last?.status_code ? ` · ${last.status_code}` : ""}
                    {last ? ` · ${formatMs(last.latency_ms, i18n.locale)}` : ""}
                  </p>
                  <pre className="max-h-64 overflow-auto rounded-md border bg-band p-2.5 font-mono text-xs wrap-anywhere whitespace-pre-wrap">
                    {last ? (last.error ?? last.response_body ?? "") : t`No attempt yet.`}
                  </pre>
                </div>
              </div>
              {row.attempt_log.length > 1 && (
                <ol className="text-sm">
                  {row.attempt_log.map((a) => (
                    <Attempt key={a.id} a={a} />
                  ))}
                </ol>
              )}
              <ErrorAlert error={redeliver.error} />
              <div className="flex items-center justify-between gap-2">
                <CopyText value={JSON.stringify(row.payload, null, 2)} />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={redeliver.isPending}
                  onClick={() =>
                    redeliver.mutate(undefined, {
                      onSuccess: () => {
                        toast(t`Queued. The new attempt shows up below in a moment.`)
                        refresh()
                        setTimeout(refresh, 2000)
                      },
                    })
                  }
                >
                  <Trans>Redeliver</Trans>
                </Button>
              </div>
            </>
          )
        }}
      </Loaded>
    </div>
  )
}

export function Deliveries({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const { workspaceId: ws } = useSession()
  const [state, setState] = useState<State>("all")
  const [open, setOpen] = useState("")
  const refresh = useRefreshLog(endpoint.id)
  const list = useInfiniteQuery({
    queryKey: keys.webhookDeliveries(ws, endpoint.id, state),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/webhooks/{webhookId}/deliveries", {
          params: {
            path: { webhookId: endpoint.id },
            query: { cursor: pageParam, limit: 25, ...(state === "all" ? {} : { state }) },
          },
        })
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  const tone = (d: WebhookDeliveryState) => (d === "succeeded" ? "good" : d === "failed" ? "late" : "warn")
  return (
    <div id="deliveries" className="scroll-mt-16">
      <Card
        title={<Trans>Deliveries</Trans>}
        text={<Trans>Newest first. Finished deliveries are kept for 7 days.</Trans>}
        rows={
          <div className="border-t">
            <Loaded query={list}>
              {() =>
                items.length === 0 ? (
                  <p className="px-4 py-4 text-sm text-muted-foreground sm:px-[18px]">
                    <Trans>Deliveries show up here once a chosen event happens.</Trans>
                  </p>
                ) : (
                  <div role="list" aria-label={t`Deliveries`}>
                    {items.map((d) => (
                      <div key={d.id} role="listitem" className="border-t first:border-t-0">
                        <button
                          type="button"
                          aria-expanded={open === d.id}
                          className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-start outline-none hover:bg-muted/60 focus-visible:bg-muted sm:px-[18px]"
                          onClick={() => setOpen(open === d.id ? "" : d.id)}
                        >
                          <ChevronRightIcon
                            className={cn("size-4 shrink-0 text-muted-foreground", open === d.id && "rotate-90")}
                          />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate font-mono text-[13px]">{d.event_type}</span>
                            <span className="text-[13px] text-muted-foreground">
                              {formatDateTime(d.created_at, i18n.locale)}
                            </span>
                          </span>
                          <Dot tone={tone(d.state)}>
                            {text.delivery[d.state]}
                            {d.last_attempt?.status_code && ` · ${d.last_attempt.status_code}`}
                          </Dot>
                        </button>
                        {open === d.id && <DeliveryDetail endpoint={endpoint.id} deliveryId={d.id} />}
                      </div>
                    ))}
                  </div>
                )
              }
            </Loaded>
          </div>
        }
        foot={
          <>
            <p>
              <Trans>25 deliveries are loaded at a time.</Trans>
            </p>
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
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segments<State>
            label={t`Deliveries`}
            value={state}
            options={[
              ["all", t`All`],
              ["pending", text.delivery.pending],
              ["succeeded", text.delivery.succeeded],
              ["failed", text.delivery.failed],
            ]}
            onChange={setState}
          />
          <Button variant="ghost" size="sm" disabled={list.isFetching} onClick={refresh}>
            <RefreshCwIcon data-icon="inline-start" />
            <Trans>Refresh</Trans>
          </Button>
        </div>
      </Card>
    </div>
  )
}
