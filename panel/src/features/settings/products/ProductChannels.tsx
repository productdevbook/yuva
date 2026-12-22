import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon, CodeIcon, MailIcon, MessageSquareIcon, SmartphoneIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { PickSelect } from "@/components/PickSelect"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { AttentionCard, Card, CardBody, CardFoot, CardHeading, CardRow } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { channelFix, channelState, channelTabLink } from "@/features/settings/products/channelState"
import { ChannelStateBadge, ChannelSummary, SendingFailure } from "@/features/settings/products/ChannelText"
import { useInboxChannels, useLinkMailbox } from "@/features/settings/products/inboxQueries"
import type { Channel, Inbox } from "@/lib/api"
import { managesInbox, readsMailbox } from "@/lib/mailbox"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { isSupport, useAllInboxes } from "@/lib/workspace"

function KindIcon({ ch }: { ch: Channel }) {
  const Icon = ch.email ? MailIcon : ch.chat ? MessageSquareIcon : ch.app ? SmartphoneIcon : CodeIcon
  return (
    <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border bg-muted/40">
      <Icon className="size-4 text-muted-foreground" />
    </span>
  )
}

function ChannelRow({ ch, manages }: { ch: Channel; manages: boolean }) {
  const body = (
    <>
      <KindIcon ch={ch} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium" dir="auto">
          {ch.name}
        </span>
        <span className="truncate text-[13px] text-muted-foreground">
          <ChannelSummary ch={ch} />
        </span>
      </span>
      <ChannelStateBadge ch={ch} />
    </>
  )
  if (!manages && !ch.chat) return <CardRow>{body}</CardRow>
  return (
    <CardRow className="gap-2 py-0 pe-2">
      <Link to={channelTabLink(ch, "settings")} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2">
        {body}
      </Link>
      {manages && (ch.chat || ch.app) && (
        <LinkButton variant="outline" size="sm" className="max-sm:hidden" to={channelTabLink(ch, "install")}>
          <Trans>Install</Trans>
        </LinkButton>
      )}
      <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </CardRow>
  )
}

function Problem({ ch }: { ch: Channel }) {
  const state = channelState(ch)
  const fix = channelFix(ch)
  const name = ch.name
  return (
    <AttentionCard
      tone={state === "taken" || state === "paused" || state === "error" ? "bad" : "warn"}
      title={
        state === "receive" ? (
          <Trans>{name} only receives mail</Trans>
        ) : state === "unproven" ? (
          <Trans>{name} does not receive mail yet</Trans>
        ) : state === "taken" ? (
          <Trans>Another workspace proved the address of {name}</Trans>
        ) : state === "identity_missing" ? (
          <Trans>Amazon SES cannot verify the sending domain of {name}</Trans>
        ) : state === "paused" ? (
          <Trans>Amazon SES paused sending for {name}</Trans>
        ) : (
          <Trans>Amazon SES refused to send for {name}</Trans>
        )
      }
      text={
        state === "receive" ? (
          <Trans>Add an SMTP account under Replies so you can answer from Yuva.</Trans>
        ) : state === "unproven" ? (
          <Trans>Until the address is verified, mail reaches only the forwarding address.</Trans>
        ) : state === "identity_missing" ? (
          <Trans>Publish the DNS records, then check again.</Trans>
        ) : state === "paused" ? (
          <Trans>Replies and broadcasts are refused until the operator reinstates it.</Trans>
        ) : undefined
      }
      action={
        fix && (
          <LinkButton size="sm" className="max-sm:h-10" to={channelTabLink(ch, fix)}>
            <Trans>Fix</Trans>
          </LinkButton>
        )
      }
    />
  )
}

function Mailboxes({ inbox, linked }: { inbox: Inbox; linked: { inbox: Inbox; channels?: Channel[] }[] }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const link = useLinkMailbox(inbox.id)
  const [pick, setPick] = useState("")
  const all = useAllInboxes().data ?? []
  const free = canManage
    ? all.filter((i) => !isSupport(i) && !i.product_inbox_id && (managesInbox(i, true) || !readsMailbox(i)))
    : []
  const name = inbox.name
  if (linked.length === 0 && free.length === 0) return null
  return (
    <Card bare>
      <CardBody>
        <CardHeading
          title={<Trans>Mailboxes</Trans>}
          text={<Trans>Team mailboxes linked to {name}; their conversations show together with its own.</Trans>}
        />
      </CardBody>
      {linked.map((x) => (
        <Link key={x.inbox.id} to={`/settings/inboxes/${x.inbox.id}`} className="block hover:bg-muted/40">
          <CardRow>
            <ProductMark inbox={x.inbox} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium" dir="auto">
                {x.inbox.name}
              </span>
              <span className="truncate text-[13px] text-muted-foreground">
                {x.channels?.[0] && <ChannelSummary ch={x.channels[0]} />}
              </span>
            </span>
            {x.channels?.[0] && <ChannelStateBadge ch={x.channels[0]} />}
            <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
          </CardRow>
        </Link>
      ))}
      {free.length > 0 && (
        <CardRow className="max-sm:flex-wrap">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-medium">
              <Trans>Link a mailbox</Trans>
            </span>
            <span className="text-[13px] text-muted-foreground">
              <Trans>Team mailboxes that belong to no product</Trans>
            </span>
          </span>
          <div className="w-56 max-sm:flex-1">
            <PickSelect
              label={t`Link a mailbox`}
              placeholder={t`Pick a mailbox`}
              value={pick}
              disabled={link.isPending}
              options={free.map((i) => [i.id, i.name])}
              onChange={setPick}
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            className="max-sm:h-10"
            disabled={!pick || link.isPending}
            onClick={() => link.mutate(pick, { onSuccess: () => setPick("") })}
          >
            <Trans>Link</Trans>
          </Button>
        </CardRow>
      )}
      {link.error ? (
        <CardBody>
          <ErrorAlert error={link.error} />
        </CardBody>
      ) : null}
      <CardFoot
        note={<Trans>Linking takes effect at once. To unlink, change the product on the mailbox's General page.</Trans>}
      />
    </Card>
  )
}

export function ProductChannels({ inbox }: { inbox: Inbox }) {
  const { canManage } = useSession()
  const product = productOf(useProducts(), inbox.id)
  const lists = useInboxChannels()
  const channels = lists.find((x) => x.inbox.id === inbox.id)?.channels
  const linked =
    product?.id === inbox.id ? lists.filter((x) => x.inbox.id !== inbox.id && productOf([product], x.inbox.id)) : []
  const manages = canManage && managesInbox(inbox, true)
  const bad = channels?.find((ch) => channelState(ch) !== "ok")
  const name = inbox.name
  return (
    <>
      {channels?.map((ch) => (
        <SendingFailure
          key={ch.id}
          ch={ch}
          named
          action={
            manages && (
              <LinkButton size="sm" className="max-sm:h-10" to={channelTabLink(ch, "replies")}>
                <Trans>Fix</Trans>
              </LinkButton>
            )
          }
        />
      ))}
      {bad && manages && <Problem ch={bad} />}
      <Card bare>
        {channels === undefined ? (
          <CardBody>
            <RowSkeletons count={2} />
          </CardBody>
        ) : channels.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
            <p className="text-sm font-medium">
              <Trans>No channels yet</Trans>
            </p>
            <p className="text-[13px] text-muted-foreground">
              <Trans>Add one so customers can write to {name}.</Trans>
            </p>
            {canManage && (
              <LinkButton size="sm" className="max-sm:h-10" to={`/setup/${inbox.id}`}>
                <Trans>Add channel</Trans>
              </LinkButton>
            )}
          </div>
        ) : (
          <div className="[&>*:first-child]:border-t-0">
            {channels.map((ch) => (
              <ChannelRow key={ch.id} ch={ch} manages={manages} />
            ))}
          </div>
        )}
        <CardFoot note={<Trans>Install shows the code to add to your site or app.</Trans>} />
      </Card>
      {isSupport(inbox) && <Mailboxes inbox={inbox} linked={linked} />}
    </>
  )
}
