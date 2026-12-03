import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"

import { ChannelIcon, InboxMark, Notice } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { GroupHeader } from "@/components/common/GroupHeader"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { FilterMenu, FilterRow } from "@/components/common/ListBox"
import { formatDuration, useEnumText } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { AddProductForm } from "@/features/settings/AddProductForm"
import { AddChannelForm } from "@/features/settings/channels/AddChannelForm"
import { ChannelSummary } from "@/features/settings/channels/ChannelSummary"
import {
  channelAction,
  channelDomain,
  ChannelPill,
  channelTabLink,
  needsAttention,
} from "@/features/settings/channels/ChannelState"
import { PersonalMailboxes } from "@/features/settings/inboxes/Mailbox"
import { useInboxChannels } from "@/features/settings/SettingsColumn"
import { SettingsGroup, SettingsList } from "@/components/common/SettingsGroup"
import { HeadLink, Page } from "@/components/common/FormParts"
import { SettingsHeader } from "@/components/common/SettingsShell"
import { useTab } from "@/features/settings/useTab"
import type { BusinessHours, Channel, Inbox, Weekday } from "@/lib/api"
import { useSession } from "@/lib/session"
import { managesInbox } from "@/lib/mailbox"
import { useInboxMembers, useLockedMailboxes } from "@/lib/workspace"

function language(tag: string, locale: string) {
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(tag) ?? tag
  } catch {
    return tag
  }
}

const DAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]

function useHours() {
  const { t, i18n } = useLingui()
  const day = new Intl.DateTimeFormat(i18n.locale, { weekday: "short", timeZone: "UTC" })
  const name = (d: Weekday) => day.format(new Date(Date.UTC(2024, 0, 1 + DAYS.indexOf(d))))
  const clock = (v: string) => (v.endsWith(":00") ? v.slice(0, 2) : v)
  return (h: BusinessHours) => {
    if (!h.enabled) return t`Always`
    if (h.intervals.length === 0) return t`not set`
    const spans = [...new Set(h.intervals.map((i) => `${clock(i.start)}–${clock(i.end)}`))]
    const days = DAYS.filter((d) => h.intervals.some((i) => i.day === d))
    const run = days.every((d, i) => i === 0 || DAYS.indexOf(d) === DAYS.indexOf(days[i - 1]) + 1)
    const which =
      days.length === 1
        ? name(days[0])
        : run
          ? `${name(days[0])}–${name(days[days.length - 1])}`
          : days.map(name).join(", ")
    return spans.length === 1 ? `${which} ${spans[0]}` : which
  }
}

function Fact({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-caption text-faint">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5 truncate">{children}</dd>
    </div>
  )
}

function openNow(h: BusinessHours, zone: string) {
  if (!h.enabled) return false
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date())
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ""
    const day = get("weekday").slice(0, 3).toLowerCase()
    const clock = `${get("hour")}:${get("minute")}`
    return h.intervals.some((i) => i.day === day && i.start.slice(0, 5) <= clock && clock < i.end.slice(0, 5))
  } catch {
    return false
  }
}

function ChannelLine({ ch }: { ch: Channel }) {
  const { canManage } = useSession()
  const action = channelAction(ch)
  const address = ch.email?.address ?? ch.chat?.allowed_origins[0]
  const text = useEnumText()
  return (
    <li className="flex min-w-0 items-center gap-2.5" data-testid="product-channel">
      <ChannelIcon kind={ch.kind} className="size-4 shrink-0 text-faint" />
      <span className="min-w-0 flex-1 truncate">
        {ch.name}
        <span className="text-faint"> · {address ?? text.channel[ch.kind]}</span>
      </span>
      <ChannelPill ch={ch} />
      {canManage && needsAttention(ch) && (
        <Link
          to={channelTabLink(ch, action.tab)}
          className="shrink-0 text-caption font-medium underline-offset-4 hover:underline"
        >
          <Trans>Fix</Trans>
        </Link>
      )}
    </li>
  )
}

function ProductCard({ inbox, channels }: { inbox: Inbox; channels?: Channel[] }) {
  const { i18n } = useLingui()
  const text = useEnumText()
  const { canManage } = useSession()
  const hours = useHours()
  const personal = !!inbox.mailbox
  const members = useInboxMembers(inbox.id).data
  const reply = inbox.expected_reply_minutes
  const within = reply !== undefined ? formatDuration(reply * 60, i18n.locale) : ""
  const domain = channelDomain(channels)
  const scheduled = openNow(inbox.business_hours, inbox.timezone)
  return (
    <SettingsGroup flush data-testid="product-card">
      <div className="flex items-center gap-3 px-4 py-4">
        <InboxMark name={inbox.name} color={inbox.branding.color} className="size-10 rounded-panel text-heading" />
        <div className="flex min-w-0 flex-1 flex-col leading-snug">
          <span className="truncate text-base font-semibold">{inbox.name}</span>
          <span className="truncate text-caption text-faint">
            {domain && <>{domain} · </>}
            {text.mode[inbox.mode]}
            {within && (
              <>
                {" · "}
                <Trans>replies within {within}</Trans>
              </>
            )}
          </span>
        </div>
        {managesInbox(inbox, true) && (
          <Button
            size="bar"
            variant="line"
            render={<Link to={`/settings/inboxes/${inbox.id}`} />}
            data-testid="product-settings"
          >
            <Trans>Settings</Trans>
          </Button>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 px-4 pt-3.5 pb-3">
        <Fact label={<Trans>Language</Trans>}>{language(inbox.default_locale, i18n.locale)}</Fact>
        <Fact label={<Trans>Hours</Trans>}>
          {scheduled && <span aria-hidden className="size-2 shrink-0 rounded-full bg-ok" />}
          <span className="truncate">{hours(inbox.business_hours)}</span>
        </Fact>
        {personal ? (
          <Fact label={<Trans>Access</Trans>}>
            {inbox.mailbox?.access === "owner" ? (
              <Trans>Yours</Trans>
            ) : inbox.mailbox?.access === "send" ? (
              <Trans>Read and send</Trans>
            ) : (
              <Trans context="mailbox access">Read</Trans>
            )}
          </Fact>
        ) : (
          <Fact label={<Trans>Members</Trans>}>{members ? members.length : "–"}</Fact>
        )}
        {!personal && (
          <Fact label={<Trans>Ratings</Trans>}>
            {inbox.ask_for_rating ? <Trans>asked after closing</Trans> : <Trans>off</Trans>}
          </Fact>
        )}
      </dl>
      <div className="mt-auto flex flex-col gap-2 border-t border-hairline px-4 py-3.5">
        {channels === undefined ? (
          <Skeleton className="h-5 w-24" />
        ) : channels.length === 0 ? (
          <p className="flex flex-wrap items-center gap-x-2 text-caption text-faint">
            <Trans>No channels yet</Trans>
            {canManage && (
              <Link
                to="/settings?view=channels"
                className="text-foreground underline-offset-4 hover:underline"
                data-testid="product-add-channel"
              >
                <Trans>Add channel</Trans>
              </Link>
            )}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {channels.map((ch) => (
              <ChannelLine key={ch.id} ch={ch} />
            ))}
          </ul>
        )}
      </div>
    </SettingsGroup>
  )
}

function ChannelGroup({ inbox, channels, only }: { inbox: Inbox; channels?: Channel[]; only: boolean }) {
  const { canManage } = useSession()
  const shown = only ? (channels ?? []).filter(needsAttention) : channels
  if (only && shown?.length === 0) return null
  const manages = managesInbox(inbox, canManage)
  return (
    <section aria-label={inbox.name} className="flex flex-col" data-testid="channel-group">
      <GroupHeader
        icon={<InboxMark name={inbox.name} color={inbox.branding.color} className="size-4.5" />}
        name={inbox.name}
        count={shown?.length}
        action={
          manages && (
            <HeadLink to={`/settings/inboxes/${inbox.id}`} testId="channel-group-settings">
              <Trans>Product settings</Trans>
            </HeadLink>
          )
        }
      />
      {shown === undefined ? (
        <ListSkeleton rows={1} />
      ) : shown.length === 0 ? (
        <p className="m-0 py-4 text-small text-faint">
          <Trans>No channels yet. Add one so customers can write to {inbox.name}.</Trans>
        </p>
      ) : (
        <SettingsList>
          {shown.map((ch) => {
            const action = channelAction(ch)
            return (
              <ListRow
                key={ch.id}
                rowId={ch.id}
                testId="channel-row"
                variant="two-line"
                to={manages ? channelTabLink(ch, action.tab) : undefined}
                icon={<ChannelIcon kind={ch.kind} className="size-4 text-muted-foreground" />}
                sender={ch.name}
                title={<ChannelSummary ch={ch} />}
                meta={<ChannelPill ch={ch} />}
                action={
                  manages && (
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
          })}
        </SettingsList>
      )}
    </section>
  )
}

export function ProductsHome() {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [inboxId] = useInboxFilter()
  const [adding, setAdding] = useState<"product" | "channel" | null>(null)
  const view = params.get("view") === "channels" ? "channels" : "products"
  const { tab, to } = useTab(["all", "attention"] as const, "all")
  const all = useInboxChannels()
  const locked = useLockedMailboxes()
  const inboxes = all.filter(({ inbox }) => !inboxId || inbox.id === inboxId)
  const loaded = inboxes.every((x) => x.channels !== undefined)
  const everyChannel = inboxes.flatMap((x) => x.channels ?? [])
  const attention = everyChannel.filter(needsAttention).length
  const num = new Intl.NumberFormat(i18n.locale)
  const count = (n: number) => (loaded ? ` · ${num.format(n)}` : "")
  const close = () => setAdding(null)
  return (
    <Page testId="settings-home">
      <SettingsHeader
        title={view === "channels" ? <Trans>Inboxes and channels</Trans> : <Trans>Products</Trans>}
        description={
          view === "channels" ? (
            <Trans>How messages reach each product</Trans>
          ) : (
            <Trans>Each product has its own name, branding, hours, team and channels</Trans>
          )
        }
        actions={
          canManage &&
          (view === "channels" ? (
            inboxes.length > 0 && (
              <Button
                size="bar"
                variant="ink"
                onClick={() => setAdding("channel")}
                disabled={!!adding}
                data-testid="channels-add"
              >
                <PlusIcon />
                <Trans>Add channel</Trans>
              </Button>
            )
          ) : (
            <Button
              size="bar"
              variant="ink"
              onClick={() => setAdding("product")}
              disabled={!!adding}
              data-testid="products-add"
            >
              <PlusIcon />
              <Trans>Add product</Trans>
            </Button>
          ))
        }
      >
        {view === "channels" && everyChannel.length > 0 && (
          <FilterRow testId="channels-filters">
            <FilterMenu
              value={tab === "all" ? "" : tab}
              onChange={(v) => navigate(to(v === "attention" ? "attention" : "all"))}
              options={[{ value: "attention", label: t`Needs attention` + count(attention) }]}
              anyLabel={t`All channels` + count(everyChannel.length)}
              label={t`Show`}
              testId="channels-show"
            />
          </FilterRow>
        )}
      </SettingsHeader>
      {adding === "product" && <AddProductForm onClose={close} />}
      {adding === "channel" && (
        <AddChannelForm inboxes={inboxes.map((x) => x.inbox)} initial={inboxId || undefined} onClose={close} />
      )}
      {inboxes.length === 0 && locked.length === 0 ? (
        <EmptyView
          title={<Trans>No products yet</Trans>}
          text={
            <Trans>
              Add one for each product or brand you answer for. Each gets its own branding, hours, team and channels.
            </Trans>
          }
          testId="products-empty"
        />
      ) : view === "channels" ? (
        tab === "attention" && loaded && attention === 0 ? (
          <EmptyView
            icon={<TriangleAlertIcon aria-hidden className="size-6 text-faint" />}
            title={<Trans>All channels work</Trans>}
            text={<Trans>Nothing needs attention right now.</Trans>}
            testId="channels-all-work"
          />
        ) : (
          <div className="flex flex-col gap-6" data-testid="settings-channels">
            {inboxes.map(({ inbox, channels }) => (
              <ChannelGroup key={inbox.id} inbox={inbox} channels={channels} only={tab === "attention"} />
            ))}
          </div>
        )
      ) : (
        <>
          {attention > 0 && (
            <Notice tone="warning" icon={TriangleAlertIcon} data-testid="products-attention">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="min-w-0 flex-1">
                  <Plural value={attention} one="# channel needs attention" other="# channels need attention" />
                </p>
                <Button variant="line" size="bar" render={<Link to="/settings?view=channels&tab=attention" />}>
                  <Trans>Open channels</Trans>
                </Button>
              </div>
            </Notice>
          )}
          <div className="grid gap-4" data-testid="settings-products">
            {inboxes.map(({ inbox, channels }) => (
              <ProductCard key={inbox.id} inbox={inbox} channels={channels} />
            ))}
          </div>
          {!inboxId && <PersonalMailboxes items={locked} />}
        </>
      )}
    </Page>
  )
}
