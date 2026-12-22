import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { DownloadIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { DataTable, type Column } from "@/components/DataTable"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { SearchField } from "@/components/SearchField"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { downloadRecipients, useDeliveries } from "@/features/broadcasts/broadcastQueries"
import { useLanguageReport } from "@/features/broadcasts/languageReport"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useDebounced } from "@/hooks/use-debounced"
import type { Broadcast, BroadcastDelivery, BroadcastDeliveryState } from "@/lib/api"
import { BROADCAST_DELIVERY_STATES, useEnumText } from "@/lib/enums"
import { useErrorText } from "@/lib/errors"
import { formatRelative, useLanguageName } from "@/lib/format"
import { toast } from "@/lib/toast"

const BAD: BroadcastDeliveryState[] = ["failed", "bounced", "complained"]
const ALL = "all"
const REPLIED = "replied"

export function Recipients({ b }: { b: Broadcast }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const errorText = useErrorText()
  const language = useLanguageName()
  const [show, setShow] = useState(ALL)
  const [query, setQuery] = useState("")
  const q = useDebounced(query.trim(), 300)
  const { tags, locale, setLocale } = useLanguageReport(b)
  const state = show === ALL || show === REPLIED ? "" : (show as BroadcastDeliveryState)
  const deliveries = useDeliveries(b.id, state, q, show === REPLIED, locale)
  const save = useMutation({
    mutationFn: () => downloadRecipients(b.id, state, query.trim(), show === REPLIED, locale),
    onError: (e) => toast(errorText(e)),
  })
  const rows = deliveries.data?.pages.flatMap((p) => p.items) ?? []
  const columns: Column<BroadcastDelivery>[] = [
    {
      key: "person",
      head: t`Person`,
      text: true,
      cell: (d) => (
        <span className="flex min-w-0 flex-col">
          <Link to={`/contacts/${d.contact.id}`} className="truncate font-medium underline-offset-4 hover:underline">
            {d.contact.name || d.email}
          </Link>
          {d.contact.name && <span className="truncate text-muted-foreground">{d.email}</span>}
        </span>
      ),
    },
    {
      key: "state",
      head: t`Status`,
      text: true,
      cell: (d) => {
        const note = d.skip_reason ? text.skipReason[d.skip_reason] : d.error
        return (
          <span className="flex flex-col items-start gap-1">
            <Badge variant={BAD.includes(d.state) ? "destructive" : "outline"}>{text.deliveryState[d.state]}</Badge>
            {note && (
              <span className="max-w-full truncate text-muted-foreground" title={note}>
                {note}
              </span>
            )}
          </span>
        )
      },
    },
    ...(tags.length > 0
      ? [
          {
            key: "language",
            head: t`Language`,
            text: true,
            from: "md" as const,
            cell: (d: BroadcastDelivery) => d.locale && language(d.locale),
          },
        ]
      : []),
    {
      key: "reply",
      head: t`Reply`,
      text: true,
      from: "sm",
      cell: (d) =>
        d.conversation_id && (
          <Link to={`/inbox/${d.conversation_id}`} className="underline underline-offset-4">
            <Trans>Open the reply</Trans>
          </Link>
        ),
    },
    {
      key: "at",
      head: t`Time`,
      from: "sm",
      cell: (d) => formatRelative(d.sent_at ?? d.created_at, i18n.locale),
    },
  ]
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SearchField label={t`Search recipients`} placeholder={t`Address or name`} value={query} onChange={setQuery} />
        <div className="w-44">
          <PickSelect
            label={t`Show`}
            value={show}
            options={[
              [ALL, t`All`],
              ...BROADCAST_DELIVERY_STATES.map((s): [string, string] => [s, text.deliveryState[s]]),
              [REPLIED, t`Only those who replied`],
            ]}
            onChange={setShow}
          />
        </div>
        {tags.length > 0 && (
          <div className="w-44">
            <PickSelect
              label={t`Language`}
              value={locale || ALL}
              options={[[ALL, t`All languages`], ...tags.map((tag): [string, string] => [tag, language(tag)])]}
              onChange={(v) => setLocale(v === ALL ? "" : v)}
            />
          </div>
        )}
        <Button variant="outline" className="ms-auto" disabled={save.isPending} onClick={() => save.mutate()}>
          <DownloadIcon data-icon="inline-start" />
          <Trans>Download CSV</Trans>
        </Button>
      </div>
      <ErrorAlert error={deliveries.error} onRetry={() => void deliveries.refetch()} />
      {(deliveries.data || deliveries.isPending) && (
        <DataTable
          label={t`Recipients`}
          columns={columns}
          rows={rows}
          rowKey={(d) => d.id}
          loading={deliveries.isPending}
          empty={
            show !== ALL || q || locale ? (
              <Trans>Nobody matches.</Trans>
            ) : (
              <Trans>Nobody is on the list of recipients yet.</Trans>
            )
          }
        />
      )}
      <MoreButton query={deliveries} />
    </>
  )
}
