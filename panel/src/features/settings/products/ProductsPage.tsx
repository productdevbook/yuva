import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon, LockIcon, PlusIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { ListSearch } from "@/components/List"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SettingCard, SettingLine, OpenCount } from "@/components/SettingRow"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useCounts } from "@/features/inbox/queries"
import { AddChannelDialog } from "@/features/settings/products/AddChannelDialog"
import { channelFix, channelTabLink, needsAttention, sendingFailure } from "@/features/settings/products/channelState"
import { ChannelStateBadge, ChannelSummary } from "@/features/settings/products/ChannelText"
import { useInboxChannels } from "@/features/settings/products/inboxQueries"
import { useMailboxOwner } from "@/features/settings/products/mailboxOwner"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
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
    <SettingLine
      className="relative hover:bg-hover"
      lead={<span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", bad ? "bg-warn" : "bg-good")} />}
      title={
        <Link
          to={channelTabLink(ch, "settings")}
          className="outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        >
          <bdi>{ch.name}</bdi>
        </Link>
      }
      text={
        <span className="wrap-anywhere">
          {text.channel[ch.kind]} · <ChannelSummary ch={ch} />
        </span>
      }
      end={
        bad && (
          <>
            <ChannelStateBadge ch={ch} />
            {canManage && (
              <LinkButton
                variant="outline"
                size="sm"
                className="relative max-sm:hidden"
                to={channelTabLink(ch, sendingFailure(ch) ? "replies" : (channelFix(ch) ?? "settings"))}
              >
                <Trans>Fix</Trans>
              </LinkButton>
            )}
          </>
        )
      }
    />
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
  const { t } = useLingui()
  return (
    <SettingCard
      title={
        <Link to={productLink(inbox.id)} className="flex items-center gap-2 hover:underline">
          <ProductMark inbox={inbox} />
          <bdi>{inbox.name}</bdi>
        </Link>
      }
      count={
        open !== undefined && (
          <Link to={`/inbox?product=${id}`} className="tabular-nums hover:text-ink hover:underline">
            <OpenCount n={open} />
          </Link>
        )
      }
      action={
        <LinkButton variant="ghost" size="sm" to={productLink(inbox.id)} aria-label={t`Settings of ${inbox.name}`}>
          <Trans>Settings</Trans>
          <ChevronRightIcon data-icon="inline-end" className="rtl:rotate-180" />
        </LinkButton>
      }
    >
      {inbox.mailbox && (
        <p className="px-4 py-2 text-[13px] text-ink-quiet">
          <Trans>Personal mailbox</Trans>
        </p>
      )}
      {channels === undefined ? (
        <RowSkeletons count={1} />
      ) : channels.length === 0 ? (
        <p className="px-4 py-3 text-ink-quiet">
          <Trans>No channels yet. Open the product's settings to add an address, a chat or an app.</Trans>
        </p>
      ) : (
        channels.map((ch) => <ChannelRow key={ch.id} ch={ch} />)
      )}
    </SettingCard>
  )
}

export function ProductsPage() {
  const { t } = useLingui()
  const [query, setQuery] = useState("")
  const { canManage } = useSession()
  const { params, set } = useAddress()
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
    return { id, inbox, channels, open: openIn(all.map((i) => i.id)), attention: !!channels?.some(needsAttention) }
  })
  const only = params.get("tab") === "attention"
  const waiting = rows.filter((r) => r.attention).length + locked.filter((i) => i.mailbox?.orphaned).length
  const q = query.trim().toLocaleLowerCase()
  const shown = rows.filter((r) => (!only || r.attention) && (!q || r.inbox.name.toLocaleLowerCase().includes(q)))
  const lockedShown = locked.filter(
    (i) => (!only || i.mailbox?.orphaned) && (!q || i.name.toLocaleLowerCase().includes(q))
  )
  const [adding, setAdding] = useState(false)
  const managed = (inboxes.data ?? []).filter((i) => managesInbox(i, canManage) && !i.mailbox)
  const add = canManage && (
    <>
      <LinkButton variant="outline" to="/setup/new">
        <Trans>Add product</Trans>
      </LinkButton>
      {managed.length > 0 && (
        <Button onClick={() => setAdding(true)}>
          <PlusIcon data-icon="inline-start" />
          <Trans>Add channel</Trans>
        </Button>
      )}
    </>
  )
  const total = rows.length + locked.length
  return (
    <SettingsPage
      part="products"
      wide
      intro={
        <Trans>Each product writes from its own address and chat window; everything lands in the one inbox.</Trans>
      }
      actions={total > 0 && add}
    >
      {(total > 8 || only || waiting > 0) && (
        <div className="flex flex-wrap items-center gap-2">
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
          {total > 8 && <ListSearch label={t`Search products`} value={query} onChange={setQuery} />}
        </div>
      )}
      {inboxes.isPending ? (
        <RowSkeletons count={3} />
      ) : total === 0 ? (
        <EmptyPage title={<Trans>No products yet</Trans>} action={add} />
      ) : shown.length + lockedShown.length === 0 ? (
        <EmptyPage
          title={only ? <Trans>Nothing needs attention right now.</Trans> : <Trans>No product matches.</Trans>}
        />
      ) : (
        <>
          {shown.map((r) => (
            <ProductBlock key={r.id} id={r.id} inbox={r.inbox} channels={r.channels} open={r.open} />
          ))}
          {lockedShown.length > 0 && (
            <SettingCard title={<Trans>Personal mailboxes</Trans>}>
              {lockedShown.map((i) => (
                <SettingLine
                  key={i.id}
                  lead={<LockIcon aria-hidden className="size-4 shrink-0 text-ink-quiet" />}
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
                      <Badge variant="outline">
                        <TriangleAlertIcon className="text-warn" />
                        <Trans>Needs an owner</Trans>
                      </Badge>
                    )
                  }
                />
              ))}
              <p className="px-4 py-2 text-[13px] text-ink-quiet">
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
