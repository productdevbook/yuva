import { Trans, useLingui } from "@lingui/react/macro"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { RefreshCwIcon } from "lucide-react"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { SettingsPart } from "@/components/SettingsPart"
import { SheetPage } from "@/components/SheetPage"
import { Button } from "@/components/ui/button"
import { Card, Dot } from "@/features/settings/Card"
import { Segments } from "@/features/settings/Options"
import { useRefreshLog } from "@/features/settings/connections/webhookQueries"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { api, unwrap, type WebhookAttempt, type WebhookDeliveryState, type WebhookEndpoint } from "@/lib/api"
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

function DeliverySheet({
  endpoint,
  deliveryId,
  onClose,
}: {
  endpoint: string
  deliveryId: string
  onClose: () => void
}) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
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
  const d = delivery.data
  const next = d?.state === "pending" && d.next_attempt_at
  return (
    <SheetPage title={d?.event_type ?? t`Delivery details`} onClose={onClose}>
      <Loaded query={delivery}>
        {(row) => (
          <>
            <Facts
              rows={[
                [t`Status`, text.delivery[row.state]],
                [t`Created`, formatDateTime(row.created_at, i18n.locale)],
                ...(next ? [[t`Next attempt`, formatDateTime(next, i18n.locale)] as [string, string]] : []),
                ["webhook-id", row.message_id],
              ]}
            />
            <Button
              variant="outline"
              className="self-start"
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
            <ErrorAlert error={redeliver.error} />
            <SettingsPart title={<Trans>Attempts</Trans>}>
              <ol className="text-sm">
                {row.attempt_log.map((a) => (
                  <Attempt key={a.id} a={a} />
                ))}
                {row.attempt_log.length === 0 && (
                  <li className="text-muted-foreground">
                    <Trans>No attempt yet.</Trans>
                  </li>
                )}
              </ol>
            </SettingsPart>
            <SettingsPart title={<Trans>Payload</Trans>}>
              <CopyText value={JSON.stringify(row.payload, null, 2)} />
            </SettingsPart>
          </>
        )}
      </Loaded>
    </SheetPage>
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
                      <button
                        key={d.id}
                        type="button"
                        className="flex min-h-12 w-full items-center gap-3 border-t px-4 py-2 text-start outline-none first:border-t-0 hover:bg-muted/60 focus-visible:bg-muted sm:px-[18px]"
                        onClick={() => setOpen(d.id)}
                      >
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
      {open && <DeliverySheet endpoint={endpoint.id} deliveryId={open} onClose={() => setOpen("")} />}
    </div>
  )
}
