import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"

import { ContactAvatar, ErrorLine, toast } from "@/components/common"
import { ToneChip } from "@/components/common/ToneChip"
import { formatDateTime, formatDuration, formatRelative } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { ContactNotes } from "@/features/contact/ContactNotes"
import { ContactSubscriptions } from "@/features/contact/ContactSubscriptions"
import { ContactVisits } from "@/features/contact/ContactVisits"
import {
  Attributes,
  ConversationFilters,
  ConversationRows,
  filterStatus,
  Identities,
  NewConversationDialog,
  sinceText,
  useContactConversations,
  type ConversationFilter,
} from "@/features/contact/ContactDetails"
import { DeleteContactDialog } from "@/features/contact/DeleteContactDialog"
import { DeviceInfo } from "@/features/contact/DeviceInfo"
import { MergeContactDialog } from "@/features/contact/MergeContactDialog"
import { useContact, useContactSummary, useContactVisits, useUpdateContact } from "@/features/contact/queries"
import { contactName } from "@/features/contact/Section"
import type { Contact } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { DetailTitle } from "@/components/common/DetailLayout"

function Block({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-t border-hairline py-5">
      <h2 className="m-0 mb-3 text-caption font-medium text-muted2">{title}</h2>
      {children}
    </section>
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

export function ContactDetail({
  id,
  duplicate,
  onNotSame,
}: {
  id: string
  duplicate?: Contact
  onNotSame?: () => void
}) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const contact = useContact(id)
  const update = useUpdateContact(id)
  const [filter, setFilter] = useState<ConversationFilter>("all")
  const conversations = useContactConversations(id, filterStatus[filter])
  const summary = useContactSummary(id).data
  const visits = useContactVisits(id)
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
          toast(t`Conversation started`)
        }}
      />
    </>
  )

  const facts = c.activity
    ? [
        {
          key: "first",
          label: t`First reply`,
          value:
            summary?.median_first_reply_seconds !== undefined
              ? formatDuration(summary.median_first_reply_seconds, i18n.locale)
              : undefined,
        },
        { key: "good", label: t`Rated good`, value: rated ? `${fmt.format(good)} / ${fmt.format(rated)}` : undefined },
      ].filter((f) => f.value)
    : []
  return (
    <article className="max-w-190" data-testid="contact-panel">
      <header className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3">
        <ContactAvatar id={c.id} name={name} className="size-13 shrink-0 text-heading font-semibold" />
        <div className="flex min-w-50 flex-1 flex-col">
          <DetailTitle value={name} className="wrap-anywhere" testId="contact-name" />
          <p className="m-0 mt-0.5 text-small text-muted-foreground" data-testid="contact-meta">
            <Trans>Contact since {since}</Trans>
            {seen && (
              <>
                {" · "}
                <span title={formatDateTime(seen, i18n.locale)} data-testid="contact-last-seen">
                  <Trans>last seen {seenText}</Trans>
                </span>
              </>
            )}
          </p>
          {tags}
        </div>
        <div className="flex gap-1.5">
          <Button variant="line" size="bar-tall" onClick={() => setStarting(true)} data-testid="new-conversation-open">
            <Trans>New conversation</Trans>
          </Button>
          {mergeButton}
          {more}
        </div>
      </header>
      <div className="mt-4 flex flex-col gap-2 empty:hidden">
        {banners}
        {duplicate && <Duplicate contact={c} duplicate={duplicate} onNotSame={onNotSame} />}
      </div>
      <div className="mt-4 mb-6 flex flex-col gap-2">
        <Identities contact={c} editable />
        {c.external_ids.length === 0 && (
          <p className="m-0 text-caption text-faint">
            <Trans>No ids yet. This person has not been identified by an app or widget.</Trans>
          </p>
        )}
      </div>
      <Block title={<Trans>Conversations</Trans>}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <ConversationFilters value={filter} onChange={setFilter} contact={c} />
            {facts.length > 0 && (
              <p className="m-0 ms-auto text-caption text-muted-foreground" data-testid="contact-summary">
                {facts.map((f) => `${f.label}: ${f.value}`).join(" · ")}
              </p>
            )}
          </div>
          <ConversationRows items={conversations.items} pending={conversations.isPending} />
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
        </div>
      </Block>
      <Block title={<Trans>Mailing lists</Trans>}>
        <ContactSubscriptions contactId={c.id} />
      </Block>
      <Block title={<Trans>Notes</Trans>}>
        <ContactNotes contactId={c.id} />
      </Block>
      {(attrCount > 0 || !!c.locale) && (
        <Block title={<Trans>Fields</Trans>}>
          <Attributes contact={c} />
          {attrCount > 0 && (
            <p className="mt-2.5 text-caption text-faint">
              <Trans>Your app or widget sends these when it identifies the contact.</Trans>
            </p>
          )}
        </Block>
      )}
      {visited && (
        <Block title={<Trans>Recent visits</Trans>}>
          <ContactVisits visits={visits} />
        </Block>
      )}
      {c.client_info && (
        <Block title={<Trans>Device</Trans>}>
          <DeviceInfo contact={c} />
        </Block>
      )}
      {dialogs}
    </article>
  )
}

function Duplicate({
  contact,
  duplicate,
  onNotSame,
}: {
  contact: Contact
  duplicate: Contact
  onNotSame?: () => void
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const [merging, setMerging] = useState(false)
  const other = contactName(duplicate, t`Unnamed contact`)
  const email = duplicate.emails[0]
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-hairline px-3 py-2 text-small"
      data-testid="contact-duplicate"
    >
      <p className="m-0 min-w-0 flex-1">
        <span className="text-muted-foreground">
          <Trans>Possible duplicate</Trans>
          {" · "}
        </span>
        <Link to={`/contacts/${duplicate.id}`} className="font-medium underline-offset-4 hover:underline">
          {other}
        </Link>
        {email && email !== other && <span className="text-muted-foreground"> · {email}</span>}
      </p>
      <span className="flex gap-1.5">
        {onNotSame && (
          <Button variant="plain" size="bar" onClick={onNotSame} data-testid="duplicate-dismiss">
            <Trans>Not the same</Trans>
          </Button>
        )}
        {canManage && (
          <Button variant="line" size="bar" onClick={() => setMerging(true)} data-testid="duplicate-merge">
            <Trans>Merge…</Trans>
          </Button>
        )}
      </span>
      {canManage && (
        <MergeContactDialog target={contact} initialSource={duplicate} open={merging} onOpenChange={setMerging} />
      )}
    </div>
  )
}
