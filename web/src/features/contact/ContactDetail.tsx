import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import { ContactAvatar, ErrorLine, toast } from "@/components/common"
import { PropertyBody, PropertyGroup, PropertyRow } from "@/components/common/PropertiesPanel"
import { ToneChip } from "@/components/common/ToneChip"
import { formatDateTime, formatDuration, formatRelative } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { ContactNotes, useNoteCount } from "@/features/contact/ContactNotes"
import { ContactSubscriptions } from "@/features/contact/ContactSubscriptions"
import { ContactVisits } from "@/features/contact/ContactVisits"
import {
  Attributes,
  ConversationFilters,
  ConversationRows,
  filterStatus,
  Identities,
  languageName,
  NewConversationDialog,
  sinceText,
  useContactConversations,
  type ConversationFilter,
} from "@/features/contact/ContactDetails"
import { DeleteContactDialog } from "@/features/contact/DeleteContactDialog"
import { DeviceInfo } from "@/features/contact/DeviceInfo"
import { MergeContactDialog } from "@/features/contact/MergeContactDialog"
import { useContact, useContactSummary, useContactVisits, useUpdateContact } from "@/features/contact/queries"
import { useContactEntries } from "@/features/contact/entries"
import { contactName } from "@/features/contact/Section"
import { Overline } from "@/components/common/Overline"
import { OverflowTabs } from "@/components/common/OverflowTabs"
import type { Contact } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { usePhoneBackTarget } from "@/components/shell/PhoneBackBar"
import { DetailTitle } from "@/components/common/DetailLayout"

type DetailTab = "details" | "activity" | "conversations" | "subscriptions" | "notes" | "device"

function Block({
  page,
  title,
  className,
  children,
}: {
  page: boolean
  title: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <section
      className={cn(
        page ? "rounded-lg border border-hairline px-4 py-3.5" : "border-t border-hairline py-5 first:border-t-0",
        className
      )}
    >
      {page ? (
        <Overline className="mb-2.5 font-semibold tracking-wider">{title}</Overline>
      ) : (
        <h2 className="m-0 mb-3 text-caption font-medium text-muted2">{title}</h2>
      )}
      {children}
    </section>
  )
}

function Stat({ value, label }: { value: string; label: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-0.5 px-1.5 py-2.5">
      <span className="text-heading leading-6 font-semibold tabular-nums">{value}</span>
      <span className="text-caption text-faint">{label}</span>
    </div>
  )
}

function Banner({ tone, children, testId }: { tone: "danger" | "warn"; children: React.ReactNode; testId: string }) {
  return (
    <p
      role="status"
      className={cn(
        "rounded-lg px-3 py-2.5 text-small leading-4.75",
        tone === "danger" ? "bg-bad-wash text-bad" : "bg-warn-wash text-warn"
      )}
      data-testid={testId}
    >
      {children}
    </p>
  )
}

export function ContactDetail({ id, page, back }: { id: string; page: boolean; back?: { to: string; label: string } }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const contact = useContact(id)
  const update = useUpdateContact(id)
  const [tab, setTab] = useState<DetailTab>("details")
  const [filter, setFilter] = useState<ConversationFilter>("all")
  const conversations = useContactConversations(id, filterStatus[filter])
  const summary = useContactSummary(id).data
  const visits = useContactVisits(id)
  const noteCount = useNoteCount(id)
  const [merging, setMerging] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [starting, setStarting] = useState(false)
  const c = contact.data
  const fmt = new Intl.NumberFormat(i18n.locale)

  if (contact.isPending) {
    return (
      <div className="flex flex-col gap-4 p-5" data-testid="contact-panel" aria-busy="true">
        <div className="flex items-center gap-3.5">
          <Skeleton className="size-14 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-3.5 w-28" />
          </div>
        </div>
        <Skeleton className="h-8 w-full rounded-lg" />
        <Skeleton className="h-16 w-full rounded-xl" />
      </div>
    )
  }
  if (!c) {
    return (
      <div className="flex flex-col gap-3 p-5" data-testid="contact-panel">
        {back && <BackLink {...back} />}
        <ErrorLine error={contact.error} />
      </div>
    )
  }

  const name = contactName(c, t`Unnamed contact`)
  const since = sinceText(c, i18n.locale)
  const seen = c.activity?.last_seen_at
  const seenText = seen ? formatRelative(seen, i18n.locale) : ""
  const good = summary?.ratings.good ?? 0
  const rated = good + (summary?.ratings.bad ?? 0)
  const visited = (visits.data?.pages[0]?.items.length ?? 0) > 0
  const attrCount = Object.keys(c.attributes ?? {}).length
  const blocked = c.blocked
  const undeliverable = c.undeliverable.length > 0

  const toggleBlock = () =>
    update.mutate(
      { blocked: !blocked },
      { onSuccess: () => toast(blocked ? t`${name} unblocked` : t`${name} blocked. Their mail is refused.`) }
    )

  const identities = (
    <Block page={page} title={<Trans>Contact and identities</Trans>}>
      <Identities contact={c} editable />
      {c.external_ids.length === 0 && (
        <p className="mt-2 text-caption text-faint">
          <Trans>No ids yet. This person has not been identified by an app or widget.</Trans>
        </p>
      )}
    </Block>
  )
  const attributes = (attrCount > 0 || !!c.locale) && (
    <Block page={page} title={<Trans>Attributes</Trans>}>
      <Attributes contact={c} />
      {attrCount > 0 && (
        <p className="mt-2.5 text-caption text-faint">
          <Trans>Your app or widget sends these when it identifies the contact.</Trans>
        </p>
      )}
    </Block>
  )
  const lists = (
    <Block page={page} title={<Trans>Mailing lists</Trans>}>
      <ContactSubscriptions contactId={c.id} />
    </Block>
  )
  const statCells = c.activity && (
    <>
      <Stat value={fmt.format(c.activity.conversations)} label={<Trans>conversations</Trans>} />
      <Stat
        value={
          summary?.median_first_reply_seconds !== undefined
            ? formatDuration(summary.median_first_reply_seconds, i18n.locale)
            : "—"
        }
        label={<Trans>first reply</Trans>}
      />
      <Stat value={rated ? `${fmt.format(good)} / ${fmt.format(rated)}` : "—"} label={<Trans>rated good</Trans>} />
    </>
  )
  const stats = statCells && (
    <Block page={page} title={<Trans>Summary</Trans>}>
      <div className="grid grid-cols-3 gap-2" data-testid="contact-summary">
        {statCells}
      </div>
    </Block>
  )
  const visitsBlock = !visits.error && (
    <Block page={page} title={<Trans>Recent visits</Trans>}>
      {visited ? (
        <ContactVisits visits={visits} />
      ) : visits.isPending ? (
        <Skeleton className="h-10 w-full" />
      ) : (
        <p className="text-faint">
          <Trans>No visits yet.</Trans>
        </p>
      )}
    </Block>
  )
  const convs = (
    <Block page={page} title={<Trans>Conversations</Trans>} className="flex flex-col gap-3">
      <ConversationFilters value={filter} onChange={setFilter} contact={c} />
      <ConversationRows items={conversations.items} roomy={page} pending={conversations.isPending} />
      {conversations.hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          className="self-center"
          onClick={() => void conversations.fetchNextPage()}
          disabled={conversations.isFetchingNextPage}
        >
          <Trans>Load more</Trans>
        </Button>
      )}
    </Block>
  )
  const notes = (
    <Block page={page} title={<Trans>Team notes</Trans>} className={page ? "border-note-border" : undefined}>
      <ContactNotes contactId={c.id} />
    </Block>
  )

  const tabs: { key: DetailTab; label: React.ReactNode; count?: string }[] = [
    { key: "details", label: <Trans>Details</Trans> },
    { key: "activity", label: <Trans>Activity</Trans> },
    {
      key: "conversations",
      label: <Trans>Conversations</Trans>,
      count: c.activity ? fmt.format(c.activity.conversations) : undefined,
    },
    { key: "subscriptions", label: <Trans>Mailing lists</Trans> },
    { key: "notes", label: <Trans>Notes</Trans>, count: noteCount && noteCount !== "0" ? noteCount : undefined },
    ...(c.client_info ? [{ key: "device" as const, label: <Trans>Device</Trans> }] : []),
  ]

  const tags = (blocked || undeliverable) && (
    <span className="mt-1 flex flex-wrap gap-1.5">
      {blocked && (
        <ToneChip tone="bad">
          <Trans>Blocked</Trans>
        </ToneChip>
      )}
      {undeliverable && (
        <ToneChip tone="warn">
          <Trans>Undeliverable</Trans>
        </ToneChip>
      )}
    </span>
  )
  const since_ = (
    <>
      <Trans>Contact since {since}</Trans>
      {seen && (
        <>
          {" · "}
          <span title={formatDateTime(seen, i18n.locale)} data-testid="contact-last-seen">
            <Trans>last seen {seenText}</Trans>
          </span>
        </>
      )}
    </>
  )
  const more = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="line" size="icon-bar" />}
        aria-label={t`More`}
        data-testid="contact-more"
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuItem
          onClick={() => {
            void navigator.clipboard?.writeText(c.id)
            toast(t`Contact id copied`)
          }}
        >
          <Trans>Copy contact id</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={toggleBlock} data-testid="contact-block">
          {blocked ? <Trans>Unblock contact</Trans> : <Trans>Block contact</Trans>}
        </DropdownMenuItem>
        {canManage && (
          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)} data-testid="contact-delete">
            <Trans>Delete contact</Trans>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const mergeButton = canManage && (
    <Button variant="line" size="bar-tall" onClick={() => setMerging(true)} data-testid="merge-contact">
      <Trans>Merge…</Trans>
    </Button>
  )
  const banners = (
    <>
      <ErrorLine error={update.error} />
      {blocked && (
        <Banner tone="danger" testId="contact-blocked">
          <Trans>
            Blocked. Mail from this contact is refused and nothing new reaches the inbox. Unblock them from the menu.
          </Trans>
        </Banner>
      )}
      {undeliverable && (
        <Banner tone="warn" testId="contact-undeliverable">
          <Trans>Some addresses are undeliverable. Clear them under Contact and identities once they work again.</Trans>
        </Banner>
      )}
    </>
  )
  const dialogs = (
    <>
      {canManage && <MergeContactDialog target={c} open={merging} onOpenChange={setMerging} />}
      {canManage && <DeleteContactDialog contact={c} name={name} open={deleting} onOpenChange={setDeleting} />}
      <NewConversationDialog
        contact={c}
        open={starting}
        onOpenChange={setStarting}
        onCreated={() => {
          setFilter("all")
          setTab("conversations")
          toast(t`Conversation started`)
        }}
      />
    </>
  )

  if (!page) {
    return (
      <article className="max-w-190" data-testid="contact-panel">
        <header className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3">
          <ContactAvatar id={c.id} name={name} className="size-13 shrink-0 text-heading font-semibold" />
          <div className="flex min-w-50 flex-1 flex-col">
            <DetailTitle value={name} className="wrap-anywhere" testId="contact-name" />
            <p className="m-0 mt-0.5 truncate text-small text-muted-foreground empty:hidden" data-testid="contact-meta">
              {c.emails[0] && c.emails[0] !== name && c.emails[0]}
              {c.emails[0] && c.emails[0] !== name && seen && " · "}
              {seen && (
                <span title={formatDateTime(seen, i18n.locale)} data-testid="contact-last-seen">
                  <Trans>last seen {seenText}</Trans>
                </span>
              )}
            </p>
            {tags}
          </div>
          <div className="flex gap-1.5">
            <Button variant="ink" size="action" onClick={() => setStarting(true)} data-testid="new-conversation-open">
              <Trans>New conversation</Trans>
            </Button>
            {mergeButton}
            {more}
          </div>
        </header>
        <div className="mt-4 flex flex-col gap-2 empty:hidden">{banners}</div>
        <OverflowTabs
          label={t`Contact`}
          current={tab}
          className="mx-0 mt-6 border-b border-hairline"
          items={tabs.map((x) => ({
            key: x.key,
            label: x.label,
            count: x.count,
            testId: `contact-tab-${x.key}`,
            onSelect: () => setTab(x.key),
          }))}
        />
        <div className="pt-1">
          {tab === "details" && <>{identities}</>}
          {tab === "activity" && visitsBlock}
          {tab === "conversations" && convs}
          {tab === "subscriptions" && lists}
          {tab === "notes" && notes}
          {tab === "device" && (
            <Block page={false} title={<Trans>Device</Trans>} className="max-w-115">
              <DeviceInfo contact={c} />
            </Block>
          )}
        </div>
        {dialogs}
      </article>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="contact-panel">
      {back && <BackLink {...back} />}
      <header className="@container flex shrink-0 flex-col gap-3.5">
        <div className="flex min-w-0 items-start gap-3.5">
          <ContactAvatar id={c.id} name={name} className="size-16 shrink-0 font-semibold" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <DetailTitle value={name} className="min-w-0 wrap-anywhere" testId="contact-name" />
            {c.emails[0] && c.emails[0] !== name && (
              <span className="truncate text-small text-muted-foreground">{c.emails[0]}</span>
            )}
            <span className="text-small text-faint">{since_}</span>
            {tags}
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            variant="ink"
            size="action"
            className="min-w-0 flex-1"
            onClick={() => setStarting(true)}
            data-testid="new-conversation-open"
          >
            <Trans>New conversation</Trans>
          </Button>
          {mergeButton}
          {more}
        </div>
        {banners}
      </header>
      <div className="grid grid-cols-wide-narrow items-start gap-4 phone:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-4">
          {convs}
          {notes}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          {identities}
          {attributes}
          {lists}
          {stats}
          {visitsBlock}
        </div>
      </div>
      {dialogs}
    </div>
  )
}

function BackLink({ to, label }: { to: string; label: string }) {
  usePhoneBackTarget({ to, label })
  return null
}

export function ContactInfo({ id, duplicate, onNotSame }: { id: string; duplicate?: Contact; onNotSame?: () => void }) {
  const c = useContact(id).data
  if (!c) return null
  return <ContactInfoBody c={c} duplicate={duplicate} onNotSame={onNotSame} />
}

function ContactInfoBody({ c, duplicate, onNotSame }: { c: Contact; duplicate?: Contact; onNotSame?: () => void }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const summary = useContactSummary(c.id).data
  const [merging, setMerging] = useState(false)
  const locale = i18n.locale
  const entries = useContactEntries(c)
  const fmt = new Intl.NumberFormat(locale)
  const seen = c.activity?.last_seen_at
  const good = summary?.ratings.good ?? 0
  const rated = good + (summary?.ratings.bad ?? 0)
  const other = duplicate ? contactName(duplicate, t`Unnamed contact`) : ""
  const otherEmail = duplicate?.emails[0]
  return (
    <>
      <PropertyGroup title={t`Contact`} testId="contact-info">
        <PropertyRow label={t`E-mail`} value={c.emails[0]} title={c.emails[0]} />
        {c.locale && <PropertyRow label={t`Language`} value={languageName(c.locale, locale)} />}
        <PropertyRow label={t`Created`} value={sinceText(c, locale)} />
        {seen && <PropertyRow label={t`Last seen`} value={formatRelative(seen, locale)} />}
      </PropertyGroup>
      {entries.length > 0 && (
        <PropertyGroup title={t`Attributes`} testId="contact-attributes">
          {entries.map((e) => (
            <PropertyRow key={e.key} label={e.raw ? e.key : e.label} value={<span title={e.value}>{e.value}</span>} />
          ))}
        </PropertyGroup>
      )}
      {c.activity && (
        <PropertyGroup title={t`Summary`}>
          <PropertyRow label={t`Conversations`} value={fmt.format(c.activity.conversations)} />
          <PropertyRow
            label={t`Open`}
            value={
              <span className={cn(c.activity.open_conversations > 0 && "text-brand")}>
                {fmt.format(c.activity.open_conversations)}
              </span>
            }
          />
          <PropertyRow
            label={t`First reply`}
            value={
              summary?.median_first_reply_seconds !== undefined
                ? formatDuration(summary.median_first_reply_seconds, locale)
                : undefined
            }
          />
          <PropertyRow label={t`Rated good`} value={rated ? `${fmt.format(good)} / ${fmt.format(rated)}` : undefined} />
        </PropertyGroup>
      )}
      {duplicate && (
        <PropertyGroup title={t`Possible duplicate`} testId="contact-duplicate">
          <PropertyBody>
            <p className="m-0 text-small leading-5 text-fg2">
              <Link to={`/contacts/${duplicate.id}`} className="font-medium underline-offset-4 hover:underline">
                {other}
              </Link>
              {otherEmail && otherEmail !== other && <span className="text-muted-foreground"> · {otherEmail}</span>}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {canManage && (
                <Button variant="line" size="bar-tall" onClick={() => setMerging(true)} data-testid="duplicate-merge">
                  <Trans>Merge…</Trans>
                </Button>
              )}
              {onNotSame && (
                <Button variant="plain" size="bar-tall" onClick={onNotSame} data-testid="duplicate-dismiss">
                  <Trans>Not the same</Trans>
                </Button>
              )}
            </div>
          </PropertyBody>
          {canManage && (
            <MergeContactDialog target={c} initialSource={duplicate} open={merging} onOpenChange={setMerging} />
          )}
        </PropertyGroup>
      )}
    </>
  )
}
