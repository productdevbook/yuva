import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { ProductMark } from "@/components/ProductMark"
import { Box } from "@/features/broadcasts/Box"
import { DELIVERABILITY, SENDERS } from "@/features/broadcasts/CampaignNav"
import { useDeliverability } from "@/features/broadcasts/deliverability"
import { addressOf, useSenderText } from "@/features/broadcasts/sender"
import { MarkText, useMarks, worst } from "@/features/broadcasts/sending/checks"
import { Daily, SendingStatus } from "@/features/broadcasts/sending/Daily"
import { useSenderRows, type SenderRow } from "@/features/broadcasts/sending/senders"
import { useScoped } from "@/features/broadcasts/useScoped"
import { formatShort } from "@/lib/format"
import { useProductInbox } from "@/lib/products"
import { useSession } from "@/lib/session"

function Line({ row }: { row: SenderRow }) {
  const { t, i18n } = useLingui()
  const at = useScoped()
  const senderText = useSenderText()
  const check = useDeliverability(row.channel?.id).data
  const marks = useMarks()
  const m = check && check.state === "received" ? marks(check) : undefined
  const when = check?.checked_at && formatShort(check.checked_at, i18n.locale)
  const tone = m ? worst([m.spf, m.dkim, m.dmarc]) : undefined
  const state =
    row.status === "no_smtp" || row.status === "no_from" ? (
      <MarkText mark={{ tone: "late", text: senderText[row.status] }} />
    ) : row.status === "no_channel" ? (
      <MarkText mark={{ tone: "late", text: t`No e-mail channel` }} />
    ) : m && tone === "good" ? (
      <MarkText mark={{ tone: "good", text: "SPF, DKIM, DMARC" }} />
    ) : m && m.dmarc.tone !== "good" ? (
      <MarkText mark={{ tone: m.dmarc.tone, text: t`No DMARC record` }} />
    ) : m ? (
      <MarkText mark={{ tone: tone ?? "warn", text: t`Check the records` }} />
    ) : (
      <span className="text-muted-foreground">{t`Not checked yet`}</span>
    )
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
      <ProductMark inbox={row.product.inbox} size="sm" />
      <span className="flex min-w-0 flex-1 basis-40 flex-col">
        <span className="truncate font-medium">{row.channel?.name ?? row.product.inbox.name}</span>
        <span className="truncate text-xs text-muted-foreground" dir="ltr">
          {addressOf(row.channel)}
        </span>
      </span>
      <span className="text-xs">{state}</span>
      <span className="w-32 text-end text-xs text-muted-foreground">
        {row.status === "ready" && when ? (
          <Trans>checked {when}</Trans>
        ) : (
          row.status !== "ready" && (
            <Link to={at(SENDERS)} className="font-medium text-late underline-offset-4 hover:underline">
              <Trans>Fix</Trans>
            </Link>
          )
        )}
      </span>
    </li>
  )
}

export function SendingSummary() {
  const at = useScoped()
  const { membership } = useSession()
  const inbox = useProductInbox()
  const rows = useSenderRows()?.filter((r) => !inbox || r.product.id === inbox)
  const broadcasts = membership.workspace.broadcasts
  if (!rows?.length && !broadcasts) return null
  return (
    <Box
      title={<Trans>Deliverability</Trans>}
      note={broadcasts && <SendingStatus broadcasts={broadcasts} />}
      actions={
        <Link to={at(DELIVERABILITY)} className="text-muted-foreground underline-offset-4 hover:underline">
          <Trans>Details</Trans> →
        </Link>
      }
    >
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        {broadcasts && (
          <div className="p-4 max-lg:border-b lg:border-e">
            <Daily broadcasts={broadcasts} />
          </div>
        )}
        <ul className="flex flex-col divide-y">
          {rows?.map((r) => (
            <Line key={r.product.id} row={r} />
          ))}
        </ul>
      </div>
    </Box>
  )
}
