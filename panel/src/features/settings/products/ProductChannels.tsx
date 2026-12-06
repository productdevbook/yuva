import { Trans, useLingui } from "@lingui/react/macro"
import { useNavigate } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { PickSelect } from "@/components/PickSelect"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { channelTabLink, channelTabs } from "@/features/settings/products/channelState"
import { ChannelStateBadge, ChannelSummary } from "@/features/settings/products/ChannelText"
import { useInboxChannels, useLinkMailbox } from "@/features/settings/products/inboxQueries"
import type { Channel, Inbox } from "@/lib/api"
import { managesInbox, readsMailbox } from "@/lib/mailbox"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { isSupport, useAllInboxes } from "@/lib/workspace"

function ChannelRows({ inbox, channels, main }: { inbox: Inbox; channels: Channel[]; main?: boolean }) {
  const navigate = useNavigate()
  const { canManage } = useSession()
  const manages = canManage && managesInbox(inbox, true)
  const open = (id: string) => {
    const ch = channels.find((c) => c.id === id)
    if (ch) void navigate(channelTabLink(ch, "settings"))
  }
  return (
    <SelectList
      label={inbox.name}
      keys={!!main}
      onOpen={manages ? open : undefined}
      rows={channels.map((ch) => ({
        id: ch.id,
        name: ch.name,
        text: <ChannelSummary ch={ch} />,
        end: (
          <span className="flex items-center gap-2">
            <ChannelStateBadge ch={ch} />
            {manages && channelTabs(ch).includes("install") && (
              <LinkButton variant="outline" size="sm" to={channelTabLink(ch, "install")}>
                <Trans>Install</Trans>
              </LinkButton>
            )}
          </span>
        ),
      }))}
    />
  )
}

export function ProductChannels({ inbox }: { inbox: Inbox }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const link = useLinkMailbox(inbox.id)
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
    <>
      {channels === undefined ? (
        <RowSkeletons count={2} />
      ) : channels.length > 0 ? (
        <ChannelRows main inbox={inbox} channels={channels} />
      ) : (
        <EmptyPage
          title={<Trans>No channels yet. Add one so customers can write to {inbox.name}.</Trans>}
          action={
            canManage && (
              <LinkButton to={`/setup/${inbox.id}`}>
                <Trans>Add channel</Trans>
              </LinkButton>
            )
          }
        />
      )}
      {isSupport(inbox) && (linked.length > 0 || free.length > 0) && (
        <SettingsPart title={<Trans>Mailboxes</Trans>}>
          {linked.map((x) => (
            <div key={x.inbox.id} className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <ProductMark inbox={x.inbox} size="sm" />
                <LinkButton variant="link" className="px-0" to={`/settings/inboxes/${x.inbox.id}`}>
                  {x.inbox.name}
                </LinkButton>
              </div>
              <ChannelRows inbox={x.inbox} channels={x.channels ?? []} />
            </div>
          ))}
          {free.length > 0 && (
            <div className="max-w-72">
              <PickSelect
                label={t`Link a mailbox`}
                placeholder={t`Link a mailbox`}
                value=""
                disabled={link.isPending}
                options={free.map((i) => [i.id, i.name])}
                onChange={(id) => link.mutate(id)}
              />
            </div>
          )}
          <ErrorAlert error={link.error} />
        </SettingsPart>
      )}
    </>
  )
}
