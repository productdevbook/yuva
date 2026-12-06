import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Badge } from "@/components/ui/badge"
import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useContactEntries } from "@/features/contact/entries"
import { useClearUndeliverable, useContact, useContactPresence } from "@/features/contact/queries"
import { useCurrent } from "@/features/conversation/current"
import { liveFacts } from "@/features/conversation/details/live"
import type { Contact } from "@/lib/api"
import { formatRelative, useLanguageName } from "@/lib/format"
import { useMinute } from "@/lib/sla"

function Addresses({ contact, name }: { contact: Contact; name: string }) {
  const { t } = useLingui()
  const clear = useClearUndeliverable(contact.id)
  const bad = (email: string) => contact.undeliverable.some((u) => u.email === email)
  return (
    <>
      {contact.emails
        .filter((e) => e !== name || bad(e))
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

function useRows(contact: Contact) {
  const { t, i18n } = useLingui()
  const language = useLanguageName()
  const now = useMinute()
  const { c, channel, actions } = useCurrent()
  const entries = useContactEntries(contact)
  const { page, device, place } = liveFacts(c, contact, channel, i18n.locale, now)
  const rows: [string, string | undefined][] = [
    ...(actions.chat
      ? ([
          [t`Page`, page],
          [t`Device`, device],
          [t`Place`, place],
        ] as [string, string][])
      : []),
    ...entries.map((e): [string, string] => [e.label, e.value]),
    [t`Language`, contact.locale && language(contact.locale)],
    ...(contact.inboxes.length > 1
      ? ([[t`Products`, contact.inboxes.map((i) => i.name).join(", ")]] as [string, string][])
      : []),
    ...contact.external_ids.map((x): [string, string] => [t`User id`, x.external_id]),
  ]
  return rows.filter((r): r is [string, string] => !!r[1])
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

function Loaded({ contact }: { contact: Contact }) {
  const { name } = useCurrent()
  const rows = useRows(contact)
  return (
    <section className="flex flex-col gap-6 text-sm">
      <div className="flex items-center gap-3">
        <PersonAvatar name={name} size="lg" />
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="truncate text-base font-semibold" dir="auto">
            {name}
          </h2>
          <Seen id={contact.id} />
          <Addresses contact={contact} name={name} />
        </div>
      </div>
      {contact.blocked && (
        <Badge variant="destructive">
          <Trans>Blocked</Trans>
        </Badge>
      )}
      {rows.length > 0 && <Facts end rows={rows} />}
      <div className="flex flex-wrap gap-2">
        <LinkButton variant="outline" size="sm" to={`/contacts/${contact.id}`}>
          <Trans>Open in People</Trans>
        </LinkButton>
        <LinkButton variant="outline" size="sm" to={`/inbox?new=conversation&contact=${contact.id}`}>
          <Trans>New conversation</Trans>
        </LinkButton>
      </div>
    </section>
  )
}

export function Person() {
  const { c } = useCurrent()
  const contact = useContact(c.contact_id)
  if (contact.data) return <Loaded contact={contact.data} />
  return contact.isPending ? <Skeleton className="h-24 w-full" /> : <ErrorAlert error={contact.error} />
}
