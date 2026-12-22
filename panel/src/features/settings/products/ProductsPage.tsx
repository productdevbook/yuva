import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon, LockIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Card, CardFoot, CardRow, CardSearch, CardStack } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { useCounts } from "@/features/inbox/queries"
import {
  channelDomain,
  channelFix,
  channelTabLink,
  needsAttention,
  sendingFailure,
} from "@/features/settings/products/channelState"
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
          className="max-sm:hidden"
          to={
            only
              ? channelTabLink(only, sendingFailure(only) ? "replies" : (channelFix(only) ?? "settings"))
              : productLink(inbox.id)
          }
        >
          <Trans>Fix</Trans>
        </LinkButton>
      )}
    </span>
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
  type Row = { id: string; name: string; text: React.ReactNode; icon: React.ReactNode; end: React.ReactNode }
  const all: Row[] = [
    ...rows
      .filter((r) => !only || r.attention)
      .map(({ id, inbox, channels, open }) => ({
        id,
        name: inbox.name,
        text: inbox.mailbox ? (
          <Trans>Personal mailbox</Trans>
        ) : (
          channelDomain(channels) || (inbox.purpose === "mail" && <Trans>Team mail</Trans>)
        ),
        icon: <ProductMark inbox={inbox} />,
        end: (
          <>
            {!!open && (
              <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums max-sm:hidden">
                <Plural value={open} other="# open" />
              </span>
            )}
            {channels && <Problems inbox={inbox} channels={channels} />}
          </>
        ),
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
  const q = query.trim().toLocaleLowerCase()
  const shown = all.filter((r) => !q || r.name.toLocaleLowerCase().includes(q))
  const add = canManage && (
    <LinkButton to="/setup/new">
      <Trans>Add product</Trans>
    </LinkButton>
  )
  return (
    <SettingsPage
      part="products"
      list
      meta={<Trans>Each product has its own channels, office hours, members and sender.</Trans>}
      actions={all.length > 0 && add}
    >
      <CardStack>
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
        ) : all.length > 0 ? (
          <Card bare>
            {all.length > 8 && (
              <CardSearch label={t`Search products`} value={query} onChange={setQuery} count={shown.length} />
            )}
            {shown.map((r) => (
              <Link key={r.id} to={productLink(r.id)} className="block hover:bg-muted/40">
                <CardRow className="min-h-12">
                  {r.icon}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium" dir="auto">
                      {r.name}
                    </span>
                    {r.text && <span className="truncate text-[13px] text-muted-foreground">{r.text}</span>}
                  </span>
                  {r.end}
                  <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                </CardRow>
              </Link>
            ))}
            {shown.length === 0 && (
              <CardRow className="justify-center text-[13px] text-muted-foreground">
                <Trans>No product matches.</Trans>
              </CardRow>
            )}
            {locked.length > 0 && (
              <CardFoot note={<Trans>A personal mailbox opens only for its owner; others see it locked.</Trans>} />
            )}
          </Card>
        ) : only ? (
          <EmptyPage title={<Trans>Nothing needs attention right now.</Trans>} />
        ) : (
          <EmptyPage title={<Trans>No products yet</Trans>} action={add} />
        )}
      </CardStack>
    </SettingsPage>
  )
}
