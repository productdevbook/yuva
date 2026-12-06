import { Trans, useLingui } from "@lingui/react/macro"
import { Fragment } from "react"
import { Link } from "react-router"

import { ChannelIcon, ErrorLine, InboxMark } from "@/components/common"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { productColor } from "@/components/common/productColor"
import { SettingsGroup, SettingsList } from "@/components/common/SettingsGroup"
import type { PrimaryAction } from "@/components/shell/PageHeader"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { AddChannelForm } from "@/features/settings/channels/AddChannelForm"
import { channelAction, ChannelPill, channelTabLink } from "@/features/settings/channels/ChannelState"
import { ChannelSummary } from "@/features/settings/channels/ChannelSummary"
import { useInboxChannels, useLinkMailbox } from "@/features/settings/inboxes/queries"
import { SettingsEmpty } from "@/features/settings/SettingsPage"
import type { Channel, Inbox } from "@/lib/api"
import { managesInbox, readsMailbox } from "@/lib/mailbox"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { isSupport, useAllInboxes } from "@/lib/workspace"

function ChannelRows({ inbox, channels }: { inbox: Inbox; channels: Channel[] }) {
  const { canManage } = useSession()
  const manages = canManage && managesInbox(inbox, true)
  return channels.map((ch) => {
    const action = channelAction(ch)
    return (
      <ListRow
        key={ch.id}
        rowId={ch.id}
        testId="channel-row"
        variant="two-line"
        to={manages ? channelTabLink(ch, "settings") : undefined}
        icon={<ChannelIcon kind={ch.kind} className="size-4 text-muted-foreground" />}
        sender={ch.name}
        title={<ChannelSummary ch={ch} />}
        meta={<ChannelPill ch={ch} />}
        action={
          manages &&
          action.tab !== "settings" && (
            <Button
              size="bar"
              variant="line"
              render={<Link to={channelTabLink(ch, action.tab)} />}
              data-testid="channel-open"
            >
              {action.label}
            </Button>
          )
        }
      />
    )
  })
}

function LinkMailbox({ inbox, free }: { inbox: Inbox; free: Inbox[] }) {
  const { t } = useLingui()
  const link = useLinkMailbox(inbox.id)
  return (
    <div className="flex flex-col gap-2">
      <NativeSelect
        size="sm"
        className="w-60 max-w-full"
        value=""
        disabled={link.isPending}
        onChange={(e) => e.target.value && link.mutate(e.target.value)}
        aria-label={t`Link a mailbox`}
        data-testid="product-link-mailbox"
      >
        <NativeSelectOption value="">{t`Link a mailbox`}</NativeSelectOption>
        {free.map((i) => (
          <NativeSelectOption key={i.id} value={i.id}>
            {i.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <ErrorLine error={link.error} />
    </div>
  )
}

export function ProductChannels({
  inbox,
  adding,
  onClose,
  add,
}: {
  inbox: Inbox
  adding: boolean
  onClose: () => void
  add?: PrimaryAction
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const product = productOf(useProducts(), inbox.id)
  const lists = useInboxChannels()
  const channels = lists.find((x) => x.inbox.id === inbox.id)?.channels
  const linked =
    product?.id === inbox.id ? lists.filter((x) => x.inbox.id !== inbox.id && productOf([product], x.inbox.id)) : []
  const all = useAllInboxes().data ?? []
  const free = canManage
    ? all.filter((i) => !isSupport(i) && !i.product_inbox_id && (managesInbox(i, true) || !readsMailbox(i)))
    : []
  return (
    <div className="flex flex-col gap-6" data-testid="settings-channels">
      {adding && <AddChannelForm inboxes={[inbox, ...linked.map((x) => x.inbox)]} onClose={onClose} />}
      {channels === undefined ? (
        <SettingsList>
          <ListSkeleton rows={2} />
        </SettingsList>
      ) : channels.length > 0 ? (
        <SettingsList label={t`Channels`}>
          <ChannelRows inbox={inbox} channels={channels} />
        </SettingsList>
      ) : (
        !adding && (
          <SettingsEmpty action={add} testId="channels-empty">
            <Trans>No channels yet. Add one so customers can write to {inbox.name}.</Trans>
          </SettingsEmpty>
        )
      )}
      {isSupport(inbox) && (linked.length > 0 || free.length > 0) && (
        <SettingsGroup plain title={<Trans>Mailboxes</Trans>} testId="product-mailboxes">
          {linked.length > 0 && (
            <SettingsList label={t`Mailboxes`}>
              {linked.map((x) => (
                <Fragment key={x.inbox.id}>
                  <ListRow
                    to={`/settings/inboxes/${x.inbox.id}`}
                    rowId={x.inbox.id}
                    icon={<InboxMark name={x.inbox.name} color={productColor(x.inbox)} className="size-4.5" />}
                    title={x.inbox.name}
                    testId="product-mailbox"
                  />
                  <ChannelRows inbox={x.inbox} channels={x.channels ?? []} />
                </Fragment>
              ))}
            </SettingsList>
          )}
          {free.length > 0 && <LinkMailbox inbox={inbox} free={free} />}
        </SettingsGroup>
      )}
    </div>
  )
}
