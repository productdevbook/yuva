import { Trans, useLingui } from "@lingui/react/macro"
import { MegaphoneIcon } from "lucide-react"

import { BroadcastListPage } from "@/features/broadcasts/BroadcastListPage"
import { LastSent } from "@/features/broadcasts/LastSent"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { Queue } from "@/features/broadcasts/Queue"
import { SendingSummary } from "@/features/broadcasts/sending/SendingSummary"
import { inView, VIEWS, whenOf, type BroadcastView } from "@/features/broadcasts/state"
import { useListNames } from "@/features/broadcasts/trigger"
import type { Broadcast } from "@/lib/api"
import { formatDateTime, formatShort } from "@/lib/format"
import { useSession } from "@/lib/session"
import { productOf, useProducts } from "@/lib/products"

function About({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  const listName = useListNames(b.inbox_id)
  const products = useProducts()
  const product = (products?.length ?? 0) > 1 ? productOf(products, b.inbox_id)?.inbox.name : undefined
  const lists = b.audience.list_ids.map(listName).join(", ") || t`No list picked`
  return [product, lists].filter(Boolean).join(" · ")
}

function Dash() {
  return <span className="text-muted-foreground">—</span>
}

export function BroadcastsPage() {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const names: Record<BroadcastView, string> = {
    all: t`All`,
    drafts: t`Drafts`,
    approval: t`Awaiting sign-off`,
    scheduled: t`Scheduled`,
    sending: t`Sending`,
    sent: t({ message: "Sent", context: "broadcast state" }),
  }
  const signoffOn = !!useSession().membership.workspace.broadcasts?.require_signoff
  const sent = (b: Broadcast) => b.counts.sent > 0
  return (
    <BroadcastListPage
      kind="once"
      label={t`Broadcasts`}
      head={t`Broadcast`}
      create={t`New broadcast`}
      search={t`Search broadcasts`}
      empty={{ icon: <MegaphoneIcon />, title: <Trans>No broadcasts yet</Trans> }}
      views={VIEWS.filter((v) => v !== "approval" || signoffOn).map((v) => [v, names[v]])}
      matches={inView}
      about={About}
      note={
        <Trans>
          Rates are of the e-mails sent. Clicks count on broadcasts that count clicks; Yuva does not track opens.
        </Trans>
      }
      above={(items) => <Queue items={items} />}
      below={(items) => (
        <>
          <LastSent items={items} />
          <SendingSummary />
        </>
      )}
      figures={[
        {
          key: "people",
          head: t`Recipients`,
          from: "sm",
          cell: (b) => (b.counts.recipients > 0 ? num(b.counts.recipients) : <Dash />),
        },
        {
          key: "clicks",
          head: t`Clicked`,
          help: t`Yuva counts clicks and replies. It does not track opens.`,
          from: "md",
          cell: (b) =>
            !sent(b) ? (
              <Dash />
            ) : b.click_tracking ? (
              percent(b.counts.clicked / b.counts.sent)
            ) : (
              <span className="text-muted-foreground">{t`off`}</span>
            ),
        },
        {
          key: "replies",
          head: t`Replied`,
          from: "md",
          cell: (b) => (sent(b) ? percent(b.counts.replied / b.counts.sent) : <Dash />),
        },
        {
          key: "when",
          head: t`Date`,
          from: "sm",
          cell: (b) => {
            const at = whenOf(b)
            return (
              at && (
                <time dateTime={at} title={formatDateTime(at, i18n.locale)} className="text-muted-foreground">
                  {formatShort(at, i18n.locale)}
                </time>
              )
            )
          },
        },
      ]}
    />
  )
}
