import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon, PlusIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts, type FactRow } from "@/components/Facts"
import { IconButton } from "@/components/IconButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useContactEntries } from "@/features/contact/entries"
import { PersonField } from "@/features/contact/PersonField"
import { TagChips } from "@/features/contact/TagChips"
import { useClearUndeliverable, useContact, useContactPresence } from "@/features/contact/queries"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import type { Open } from "@/features/conversation/open"
import { liveFacts } from "@/features/conversation/details/live"
import type { Contact } from "@/lib/api"
import { formatRelative, useLanguageName } from "@/lib/format"
import { useMinute } from "@/lib/sla"

function Addresses({ contact, name, shown }: { contact: Contact; name: string; shown?: string }) {
  const { t } = useLingui()
  const clear = useClearUndeliverable(contact.id)
  const bad = (email: string) => contact.undeliverable.some((u) => u.email === email)
  return (
    <>
      {contact.emails
        .filter((e) => (e !== name && e !== shown) || bad(e))
        .map((email) => (
          <div key={email} className="flex min-w-0 items-center gap-2">
            <span className="truncate text-muted-foreground" title={email}>
              {email}
            </span>
            {bad(email) && (
              <>
                <Badge variant="destructive">
                  <Trans>Undeliverable</Trans>
                </Badge>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={clear.isPending}
                  onClick={() => clear.mutate(email)}
                  aria-label={t`Allow e-mail to ${email} again`}
                >
                  <Trans>Clear</Trans>
                </Button>
              </>
            )}
          </div>
        ))}
      <ErrorAlert error={clear.error} />
    </>
  )
}

function useRows(contact: Contact, onOpen: (open: Open) => void) {
  const { t, i18n } = useLingui()
  const language = useLanguageName()
  const now = useMinute()
  const { c, channel, actions, editable } = useCurrent()
  const { fields, others } = useContactEntries(contact)
  const { page, device, place } = liveFacts(c, contact, channel, i18n.locale, now)
  const rows: FactRow[] = [
    ...(actions.chat
      ? ([
          [t`Page`, page],
          [t`Device`, device],
          [t`Place`, place],
        ] satisfies FactRow[])
      : []),
    [
      t`People tags`,
      (editable || contact.tag_ids.length > 0) && (
        <span key="tags" className="flex flex-wrap items-center justify-end gap-1.5">
          <TagChips ids={contact.tag_ids} />
          {editable && (
            <IconButton size="icon-xs" label={t`Add or remove tags`} onClick={() => onOpen("tags")}>
              <PlusIcon />
            </IconButton>
          )}
        </span>
      ),
      "tags",
    ],
    ...fields.map((f): FactRow => [f.name, <PersonField key={f.id} contact={contact} field={f} end />, f.id]),
    ...others.map((e): FactRow => [e.label, e.value, `attribute.${e.key}`]),
    [t`Language`, contact.locale && language(contact.locale)],
    ...(contact.inboxes.length > 1
      ? ([[t`Products`, contact.inboxes.map((i) => i.name).join(", ")]] satisfies FactRow[])
      : []),
    ...contact.external_ids.map((x): FactRow => [t`User id`, x.external_id, `${x.inbox_id} ${x.external_id}`]),
  ]
  return rows.filter((r) => !!r[1])
}

function Seen({ id }: { id: string }) {
  const { i18n } = useLingui()
  const now = useMinute()
  const presence = useContactPresence(id).data
  if (presence?.online)
    return (
      <span className="text-good">
        <Trans>Online now</Trans>
      </span>
    )
  if (!presence?.last_seen_at) return null
  return <span className="text-muted-foreground">{formatRelative(presence.last_seen_at, i18n.locale, now)}</span>
}

function Loaded({ contact, onOpen }: { contact: Contact; onOpen: (open: Open) => void }) {
  const { t } = useLingui()
  const { name } = useCurrent()
  const rows = useRows(contact, onOpen)
  const mail = contact.emails.find((e) => e !== name && !contact.undeliverable.some((u) => u.email === e))
  return (
    <Section>
      <Link
        to={`/contacts/${contact.id}`}
        title={t`Open in People`}
        className="-mx-4 -mt-4 flex min-h-[52px] items-center gap-3 px-4 py-2 outline-none hover:bg-neutral-tint focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <PersonAvatar name={name} size="lg" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium" dir="auto">
            {name}
          </span>
          {mail && <span className="truncate text-[13px] leading-[18px] text-ink-quiet">{mail}</span>}
        </span>
        <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-ink-quiet rtl:rotate-180" />
      </Link>
      <div className="flex min-w-0 flex-col">
        <Addresses contact={contact} name={name} shown={mail} />
        <Seen id={contact.id} />
      </div>
      {contact.blocked && (
        <Badge variant="destructive">
          <Trans>Blocked</Trans>
        </Badge>
      )}
      {rows.length > 0 && <Facts end rows={rows} />}
      <Link
        to={`/inbox?new=conversation&contact=${contact.id}`}
        className="self-start text-[13px] font-medium text-primary hover:underline"
      >
        <Trans>New conversation with this person</Trans>
      </Link>
    </Section>
  )
}

export function Person({ onOpen }: { onOpen: (open: Open) => void }) {
  const { c } = useCurrent()
  const contact = useContact(c.contact_id)
  if (contact.data) return <Loaded contact={contact.data} onOpen={onOpen} />
  return (
    <div className="p-4">
      {contact.isPending ? <Skeleton className="h-24 w-full" /> : <ErrorAlert error={contact.error} />}
    </div>
  )
}
