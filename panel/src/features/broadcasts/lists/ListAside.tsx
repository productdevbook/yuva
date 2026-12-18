import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, DownloadIcon, PlusIcon, SendIcon, TriangleAlertIcon, ZapIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Facts } from "@/components/Facts"
import { ProductMark } from "@/components/ProductMark"
import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { broadcastLink } from "@/features/broadcasts/link"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { addressOf } from "@/features/broadcasts/sender"
import { useScoped } from "@/features/broadcasts/useScoped"
import type { MailingList } from "@/lib/api"
import { formatDate, formatShort } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"

export function ListAside({
  list,
  onSettings,
  onExport,
  onNew,
}: {
  list: MailingList
  onSettings: () => void
  onExport: () => void
  onNew: (triggered: boolean) => void
}) {
  const { t, i18n } = useLingui()
  const at = useScoped()
  const { canManage } = useSession()
  const products = useProducts()
  const product = productOf(products, list.inbox_id)
  const channels = useInboxChannels(list.inbox_id).data
  const channel = channels?.find((c) => c.id === list.channel_id) ?? channels?.find((c) => c.kind === "email")
  const all = useBroadcasts(list.inbox_id).data?.pages.flatMap((p) => p.items) ?? []
  const sentTo = all
    .filter((b) => b.kind === "once" && b.state === "sent" && b.audience.list_ids.includes(list.id))
    .slice(0, 5)
  const starts = all.filter(
    (b) => b.kind === "triggered" && b.trigger?.event === "subscribed" && b.trigger.list_id === list.id
  )
  const yes = t`Yes`
  const no = t`No`
  return (
    <>
      <Side
        title={
          <span className="flex items-center justify-between">
            <Trans>Sender</Trans>
            {canManage && (
              <button type="button" className="font-normal hover:underline" onClick={onSettings}>
                <Trans>Change</Trans>
              </button>
            )}
          </span>
        }
      >
        {channel ? (
          <p className="flex flex-col gap-1">
            <span className="flex items-center gap-2 font-medium">
              {product && <ProductMark inbox={product.inbox} size="sm" />}
              {channel.name}
            </span>
            <span className="font-mono text-xs text-muted-foreground" dir="ltr">
              {addressOf(channel)}
            </span>
            {list.sender_ready ? (
              <span className="flex items-center gap-1.5 text-xs text-good">
                <CircleCheckIcon className="size-3.5" />
                <Trans>Ready to send</Trans>
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-xs text-warn">
                <TriangleAlertIcon className="size-3.5" />
                <Trans>Cannot send yet</Trans>
              </span>
            )}
          </p>
        ) : (
          <p className="text-muted-foreground">
            <Trans>No e-mail channel yet.</Trans>
          </p>
        )}
      </Side>
      <Side title={<Trans>List</Trans>}>
        <Facts
          rows={[
            [t`Visibility`, list.public ? t`Public` : t`Private`],
            [t`Double opt-in`, list.double_opt_in ? t`Confirmation asked` : t`No confirmation`],
            [t`Marketing`, list.commercial ? yes : no],
            [t`Welcome mail`, list.welcome ? yes : no],
            [t`Created`, formatDate(list.created_at, i18n.locale)],
          ]}
        />
      </Side>
      <Side title={<Trans>Sent to this list</Trans>}>
        {sentTo.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {sentTo.map((b) => (
              <li key={b.id} className="flex items-center gap-2">
                <SendIcon className="size-3.5 shrink-0 text-good" />
                <Link to={at(broadcastLink(b.id))} className="min-w-0 flex-1 truncate hover:underline" dir="auto">
                  {b.name}
                </Link>
                {b.finished_at && (
                  <span className="text-xs text-muted-foreground">{formatShort(b.finished_at, i18n.locale)}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && !list.archived_at && (
          <Button variant="outline" size="sm" className="w-fit" onClick={() => onNew(false)}>
            <PlusIcon data-icon="inline-start" />
            <Trans>Broadcast to this list</Trans>
          </Button>
        )}
      </Side>
      <Side title={<Trans>Starts on joining</Trans>}>
        {starts.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {starts.map((b) => (
              <li key={b.id} className="flex items-center gap-2">
                <ZapIcon className="size-3.5 shrink-0 text-muted-foreground" />
                <Link to={at(broadcastLink(b.id))} className="min-w-0 flex-1 truncate hover:underline" dir="auto">
                  {b.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            <Trans>No triggered e-mail starts when someone joins this list.</Trans>
          </p>
        )}
        {canManage && !list.archived_at && (
          <Button variant="outline" size="sm" className="w-fit" onClick={() => onNew(true)}>
            <PlusIcon data-icon="inline-start" />
            <Trans>Triggered e-mail</Trans>
          </Button>
        )}
      </Side>
      {canManage && (
        <Side title={<Trans>Consent records</Trans>}>
          <p className="text-muted-foreground">
            <Trans>
              One row per event: who agreed or left, when, how, from which page and what text they saw. Proof for GDPR
              and KVKK.
            </Trans>
          </p>
          <Button variant="outline" size="sm" className="w-fit" onClick={onExport}>
            <DownloadIcon data-icon="inline-start" />
            <Trans>Consent export</Trans>
          </Button>
        </Side>
      )}
    </>
  )
}
