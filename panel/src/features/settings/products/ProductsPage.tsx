import { Trans, useLingui } from "@lingui/react/macro"
import { LockIcon, PlusIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Pill } from "@/components/Pill"
import { SettingCard, SettingLine, OpenCount } from "@/components/SettingRow"
import { Button } from "@/components/ui/button"
import { useCounts } from "@/features/inbox/queries"
import { AddChannelDialog } from "@/features/settings/products/AddChannelDialog"
import { channelFix, channelTabLink, needsAttention, sendingFailure } from "@/features/settings/products/channelState"
import { ChannelSummary } from "@/features/settings/products/ChannelText"
import { useInboxChannels } from "@/features/settings/products/inboxQueries"
import { useMailboxOwner } from "@/features/settings/products/mailboxOwner"
import { SettingsPage } from "@/features/settings/SettingsPage"
import type { Channel, Inbox } from "@/lib/api"
import { managesInbox } from "@/lib/mailbox"
import { useEnumText } from "@/lib/enums"
import { useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useInboxes, useLockedMailboxes } from "@/lib/workspace"

const productLink = (id: string) => `/settings/inboxes/${id}`

function ChannelRow({ ch }: { ch: Channel }) {
  const { canManage } = useSession()
  const text = useEnumText()
  const bad = needsAttention(ch)
  return (
    <div className="y-li relative">
      <span aria-hidden className={cn("y-dot", bad && "y-wa")} />
      <span className="y-grow y-col">
        <Link
          to={channelTabLink(ch, "settings")}
          className="y-t outline-none after:absolute after:inset-0 hover:underline focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        >
          <bdi>{ch.name}</bdi>
        </Link>
        <span className="y-sub wrap-anywhere">
          {text.channel[ch.kind]} · <ChannelSummary ch={ch} />
        </span>
      </span>
      {bad && canManage && (
        <LinkButton
          variant="outline"
          size="sm"
          className="relative"
          to={channelTabLink(ch, sendingFailure(ch) ? "replies" : (channelFix(ch) ?? "settings"))}
        >
          <Trans>Fix</Trans>
        </LinkButton>
      )}
    </div>
  )
}

function ProductBlock({
  id,
  inbox,
  channels,
  open,
}: {
  id: string
  inbox: Inbox
  channels?: Channel[]
  open?: number
}) {
  return (
    <section className="y-cd" aria-label={inbox.name}>
      <div className="y-ch">
        <h2>
          <Link to={productLink(inbox.id)} className="y-row hover:underline">
            <ProductMark inbox={inbox} size="sm" />
            <bdi>{inbox.name}</bdi>
          </Link>
        </h2>
        {open !== undefined && (
          <Link to={`/inbox?product=${id}`} className="y-n hover:underline">
            <OpenCount n={open} />
          </Link>
        )}
      </div>
      {inbox.mailbox && (
        <p className="y-s13 y-q px-4 py-2">
          <Trans>Personal mailbox</Trans>
        </p>
      )}
      {channels === undefined ? (
        <RowSkeletons count={1} />
      ) : channels.length === 0 ? (
        <p className="y-q px-4 py-3">
          <Trans>No channels yet. Open the product's settings to add an address, a chat or an app.</Trans>
        </p>
      ) : (
        channels.map((ch) => <ChannelRow key={ch.id} ch={ch} />)
      )}
    </section>
  )
}

export function ProductsPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const inboxes = useInboxes()
  const products = useProducts() ?? []
  const locked = useLockedMailboxes()
  const ownerOf = useMailboxOwner()
  const byInbox = new Map(useInboxChannels().map((x) => [x.inbox.id, x.channels]))
  const counts = useCounts(["conversation"], null).data
  const openIn = (ids: string[]) =>
    counts && ids.reduce((n, id) => n + (counts.inboxes.find((c) => c.id === id)?.count ?? 0), 0)
  const rows = products.map(({ id, inbox, inboxes: all }) => {
    const lists = all.map((i) => byInbox.get(i.id))
    const channels = lists.every((l) => l !== undefined) ? lists.flatMap((l) => l ?? []) : undefined
    return { id, inbox, channels, open: openIn(all.map((i) => i.id)) }
  })
  const [adding, setAdding] = useState(false)
  const managed = (inboxes.data ?? []).filter((i) => managesInbox(i, canManage) && !i.mailbox)
  const total = rows.length + locked.length
  return (
    <SettingsPage
      part="products"
      page="Channels"
      wide
      intro={
        <Trans>Each product writes from its own address and chat window; everything lands in the one inbox.</Trans>
      }
      actions={
        canManage &&
        managed.length > 0 && (
          <Button onClick={() => setAdding(true)}>
            <PlusIcon data-icon="inline-start" />
            <Trans>Add channel</Trans>
          </Button>
        )
      }
    >
      {inboxes.isPending ? (
        <RowSkeletons count={3} />
      ) : total === 0 ? (
        <EmptyPage
          title={<Trans>No products yet</Trans>}
          action={
            canManage && (
              <LinkButton variant="outline" to="/setup/new">
                <Trans>Add product</Trans>
              </LinkButton>
            )
          }
        />
      ) : (
        <>
          {rows.map((r) => (
            <ProductBlock key={r.id} id={r.id} inbox={r.inbox} channels={r.channels} open={r.open} />
          ))}
          {locked.length > 0 && (
            <SettingCard title={<Trans>Personal mailboxes</Trans>}>
              {locked.map((i) => (
                <SettingLine
                  key={i.id}
                  lead={<LockIcon aria-hidden className="y-i y-q" size={16} />}
                  title={
                    <Link to={productLink(i.id)} className="hover:underline">
                      <bdi>{i.name}</bdi>
                    </Link>
                  }
                  text={
                    i.mailbox?.orphaned ? (
                      <Trans>No owner</Trans>
                    ) : (
                      <Trans>Personal mailbox of {ownerOf(i) ?? t`a member`}</Trans>
                    )
                  }
                  end={
                    i.mailbox?.orphaned && (
                      <Pill tone="warn">
                        <TriangleAlertIcon aria-hidden />
                        <Trans>Needs an owner</Trans>
                      </Pill>
                    )
                  }
                />
              ))}
              <p className="y-cf y-s13 y-q">
                <Trans>A personal mailbox opens only for its owner; others see it locked.</Trans>
              </p>
            </SettingCard>
          )}
        </>
      )}
      {adding && <AddChannelDialog products={managed} onClose={() => setAdding(false)} />}
    </SettingsPage>
  )
}
