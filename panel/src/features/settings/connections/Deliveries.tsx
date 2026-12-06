import { Trans, useLingui } from "@lingui/react/macro"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { SheetPage } from "@/components/SheetPage"
import { Button } from "@/components/ui/button"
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
  return (
    <SettingsPart
      title={<Trans>Deliveries</Trans>}
      text={<Trans>Newest first. Finished deliveries are kept for 7 days.</Trans>}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Choices<State>
          size="sm"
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
          <Trans>Refresh</Trans>
        </Button>
      </div>
      <Loaded query={list}>
        {() =>
          items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <Trans>Deliveries show up here once a subscribed event happens.</Trans>
            </p>
          ) : (
            <SelectList
              label={t`Deliveries`}
              keys={false}
              onOpen={setOpen}
              rows={items.map((d) => ({
                id: d.id,
                name: d.event_type,
                text: formatDateTime(d.created_at, i18n.locale),
                end: (
                  <span className={d.state === "failed" ? "text-late" : "text-muted-foreground"}>
                    {text.delivery[d.state]}
                    {d.last_attempt?.status_code && ` · ${d.last_attempt.status_code}`}
                  </span>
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
      {open && <DeliverySheet endpoint={endpoint.id} deliveryId={open} onClose={() => setOpen("")} />}
    </SettingsPart>
  )
}
