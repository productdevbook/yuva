import { Trans, useLingui } from "@lingui/react/macro"
import { LockIcon, TriangleAlertIcon } from "lucide-react"
import { useNavigate } from "react-router"

import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SelectList, type SelectRow } from "@/components/SelectList"
import { Badge } from "@/components/ui/badge"
import { channelDomain, channelFix, channelTabLink, needsAttention } from "@/features/settings/products/channelState"
import { ChannelStateBadge } from "@/features/settings/products/ChannelText"
import { useInboxChannels } from "@/features/settings/products/inboxQueries"
import { useMailboxOwner } from "@/features/settings/products/mailboxOwner"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import type { Channel, Inbox } from "@/lib/api"
import { useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { useInboxes, useLockedMailboxes } from "@/lib/workspace"

const productLink = (id: string) => `/settings/inboxes/${id}`

function Problems({ inbox, channels }: { inbox: Inbox; channels: Channel[] }) {
  const { i18n } = useLingui()
  const { canManage } = useSession()
  const bad = channels.filter(needsAttention)
  if (channels.length === 0)
    return (
      <span className="text-muted-foreground">
        <Trans>No channels yet</Trans>
      </span>
    )
  if (bad.length === 0) return null
  const only = bad.length === 1 ? bad[0] : undefined
  const count = new Intl.NumberFormat(i18n.locale).format(bad.length)
  return (
    <span className="flex items-center gap-2">
      {only ? (
        <ChannelStateBadge ch={only} />
      ) : (
        <Badge variant="outline">
          <TriangleAlertIcon className="text-warn" />
          <Trans>Needs attention</Trans> · {count}
        </Badge>
      )}
      {canManage && (
        <LinkButton
          variant="outline"
          size="sm"
          to={only ? channelTabLink(only, channelFix(only) ?? "settings") : productLink(inbox.id)}
        >
          <Trans>Fix</Trans>
        </LinkButton>
      )}
    </span>
  )
}

export function ProductsPage() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const inboxes = useInboxes()
  const products = useProducts() ?? []
  const locked = useLockedMailboxes()
  const ownerOf = useMailboxOwner()
  const byInbox = new Map(useInboxChannels().map((x) => [x.inbox.id, x.channels]))
  const rows = products.map(({ id, inbox, inboxes: all }) => {
    const lists = all.map((i) => byInbox.get(i.id))
    const channels = lists.every((l) => l !== undefined) ? lists.flatMap((l) => l ?? []) : undefined
    return { id, inbox, channels, attention: !!channels?.some(needsAttention) }
  })
  const only = params.get("tab") === "attention"
  const waiting = rows.filter((r) => r.attention).length + locked.filter((i) => i.mailbox?.orphaned).length
  const shown: SelectRow[] = [
    ...rows
      .filter((r) => !only || r.attention)
      .map(({ id, inbox, channels }) => ({
        id,
        name: inbox.name,
        text: inbox.mailbox ? (
          <Trans>Personal mailbox</Trans>
        ) : (
          channelDomain(channels) || (inbox.purpose === "mail" && <Trans>Team mail</Trans>)
        ),
        icon: <ProductMark inbox={inbox} />,
        end: channels && <Problems inbox={inbox} channels={channels} />,
      })),
    ...locked
      .filter((i) => !only || i.mailbox?.orphaned)
      .map((i) => {
        const owner = ownerOf(i) ?? t`a member`
        return {
          id: i.id,
          name: i.name,
          text: i.mailbox?.orphaned ? <Trans>No owner</Trans> : <Trans>Personal mailbox of {owner}</Trans>,
          icon: (
            <span className="grid size-8 place-items-center">
              <LockIcon className="size-4 text-muted-foreground" />
            </span>
          ),
          end: i.mailbox?.orphaned && (
            <Badge variant="outline">
              <TriangleAlertIcon className="text-warn" />
              <Trans>Needs an owner</Trans>
            </Badge>
          ),
        }
      }),
  ]
  const add = canManage && (
    <LinkButton to="/setup/new">
      <Trans>Add product</Trans>
    </LinkButton>
  )
  return (
    <SettingsPage part="products" list actions={shown.length > 0 && add}>
      {(only || waiting > 0) && (
        <Choices
          size="sm"
          label={t`Show`}
          value={only ? "attention" : "all"}
          options={[
            ["all", t`All products`],
            ["attention", `${t`Needs attention`} ${waiting}`],
          ]}
          onChange={(v) => set({ tab: v === "all" ? "" : v })}
        />
      )}
      {inboxes.isPending ? (
        <RowSkeletons count={3} />
      ) : shown.length > 0 ? (
        <SelectList label={t`Products`} rows={shown} onOpen={(id) => void navigate(productLink(id))} />
      ) : only ? (
        <EmptyPage title={<Trans>Nothing needs attention right now.</Trans>} />
      ) : (
        <EmptyPage title={<Trans>No products yet</Trans>} action={add} />
      )}
    </SettingsPage>
  )
}
