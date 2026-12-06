import { Trans, useLingui } from "@lingui/react/macro"
import { LockIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import { InboxMark } from "@/components/common"
import { StatusTag } from "@/components/common/FormParts"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { productColor } from "@/components/common/productColor"
import { SettingsList } from "@/components/common/SettingsGroup"
import type { PrimaryAction } from "@/components/shell/PageHeader"
import { Button } from "@/components/ui/button"
import { AddProductForm } from "@/features/settings/AddProductForm"
import {
  channelAction,
  channelDomain,
  channelTabLink,
  ChannelStateText,
  needsAttention,
} from "@/features/settings/channels/ChannelState"
import { useMailboxOwner } from "@/features/settings/inboxes/Mailbox"
import { useInboxChannels } from "@/features/settings/inboxes/queries"
import { SettingsEmpty, SettingsPage } from "@/features/settings/SettingsPage"
import { useTab } from "@/features/settings/useTab"
import type { Channel, Inbox } from "@/lib/api"
import { useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { useInboxes, useLockedMailboxes } from "@/lib/workspace"

function ProductRow({ inbox, channels }: { inbox: Inbox; channels?: Channel[] }) {
  const { i18n } = useLingui()
  const { canManage } = useSession()
  const fmt = new Intl.NumberFormat(i18n.locale)
  const to = `/settings/inboxes/${inbox.id}`
  const problems = channels?.filter(needsAttention) ?? []
  const only = problems.length === 1 ? problems[0] : undefined
  return (
    <ListRow
      to={to}
      rowId={inbox.id}
      icon={<InboxMark name={inbox.name} color={productColor(inbox)} className="size-4.5" />}
      title={inbox.name}
      secondary={
        inbox.mailbox ? (
          <Trans>Personal mailbox</Trans>
        ) : (
          channelDomain(channels) || (inbox.purpose === "mail" && <Trans>Team mail</Trans>)
        )
      }
      meta={
        only ? (
          <StatusTag tone="warning">
            <ChannelStateText ch={only} />
          </StatusTag>
        ) : problems.length > 0 ? (
          <StatusTag tone="warning">
            <Trans>Needs attention</Trans> · {fmt.format(problems.length)}
          </StatusTag>
        ) : (
          channels?.length === 0 && <Trans>No channels yet</Trans>
        )
      }
      action={
        canManage &&
        problems.length > 0 && (
          <Button
            size="bar"
            variant="line"
            render={<Link to={only ? channelTabLink(only, channelAction(only).tab) : to} />}
            data-testid="product-fix"
          >
            <Trans>Fix</Trans>
          </Button>
        )
      }
      testId="product-row"
    />
  )
}

function LockedRow({ inbox }: { inbox: Inbox }) {
  const { t } = useLingui()
  const owner = useMailboxOwner(inbox) ?? t`a member`
  const orphaned = inbox.mailbox?.orphaned
  return (
    <ListRow
      to={`/settings/inboxes/${inbox.id}`}
      rowId={inbox.id}
      icon={<LockIcon aria-hidden className="size-4 text-muted-foreground" />}
      title={inbox.name}
      secondary={orphaned ? <Trans>No owner</Trans> : <Trans>Personal mailbox of {owner}</Trans>}
      meta={
        orphaned && (
          <StatusTag tone="warning">
            <Trans>Needs an owner</Trans>
          </StatusTag>
        )
      }
      testId="locked-mailbox-row"
    />
  )
}

export function ProductsPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const [adding, setAdding] = useState(false)
  const { tab, to } = useTab(["all", "attention"] as const, "all")
  const loading = useInboxes().isPending
  const products = useProducts() ?? []
  const locked = useLockedMailboxes()
  const byInbox = new Map(useInboxChannels().map((x) => [x.inbox.id, x.channels]))
  const rows = products.map(({ id, inbox, inboxes }) => {
    const lists = inboxes.map((i) => byInbox.get(i.id))
    const channels = lists.every((l) => l !== undefined) ? lists.flatMap((l) => l ?? []) : undefined
    return { id, inbox, channels, attention: !!channels?.some(needsAttention) }
  })
  const orphaned = locked.filter((i) => i.mailbox?.orphaned)
  const only = tab === "attention"
  const attention = rows.filter((r) => r.attention)
  const shown = only ? attention : rows
  const shownLocked = only ? orphaned : locked
  const waiting = attention.length + orphaned.length
  const add: PrimaryAction | undefined =
    canManage && !adding ? { label: t`Add product`, onClick: () => setAdding(true), testId: "products-add" } : undefined
  return (
    <SettingsPage
      part="products"
      width="list"
      primary={add}
      states={
        only || waiting > 0
          ? {
              label: t`Show`,
              current: tab,
              items: [
                { key: "all", label: t`All products`, to: to("all"), count: rows.length + locked.length },
                {
                  key: "attention",
                  label: t`Needs attention`,
                  to: to("attention"),
                  count: waiting,
                  testId: "products-attention",
                },
              ],
            }
          : undefined
      }
    >
      {adding && <AddProductForm onClose={() => setAdding(false)} />}
      {loading ? (
        <SettingsList>
          <ListSkeleton rows={3} />
        </SettingsList>
      ) : shown.length + shownLocked.length > 0 ? (
        <SettingsList label={t`Products`} testId="settings-products">
          {shown.map((r) => (
            <ProductRow key={r.id} inbox={r.inbox} channels={r.channels} />
          ))}
          {shownLocked.map((i) => (
            <LockedRow key={i.id} inbox={i} />
          ))}
        </SettingsList>
      ) : only ? (
        <SettingsEmpty testId="channels-all-work">
          <Trans>Nothing needs attention right now.</Trans>
        </SettingsEmpty>
      ) : (
        !adding && (
          <SettingsEmpty action={add} testId="products-empty">
            <Trans>No products yet</Trans>
          </SettingsEmpty>
        )
      )}
    </SettingsPage>
  )
}
