import { Trans, useLingui } from "@lingui/react/macro"
import { lazy, Suspense, useState } from "react"
import { Link } from "react-router"

import { ErrorLine } from "@/components/common/ErrorLine"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { DetailRows, ProductRows, Seen } from "@/features/contact/ContactCard"
import { useContact, useContactPresence } from "@/features/contact/queries"
import { useCurrent } from "@/features/conversation/current"
import { liveFacts } from "@/features/conversation/details/live"
import { useNow } from "@/hooks/use-now"
import { useSession } from "@/lib/session"

const NewConversationDialog = lazy(() =>
  import("@/features/contact/ContactDetails").then((m) => ({ default: m.NewConversationDialog }))
)
const MergeContactDialog = lazy(() =>
  import("@/features/contact/MergeContactDialog").then((m) => ({ default: m.MergeContactDialog }))
)

function Live() {
  const { i18n } = useLingui()
  const { c, contact, channel, actions } = useCurrent()
  const now = useNow(60_000)
  const online = useContactPresence(c.contact_id).data?.online
  const { page: path, device, place } = liveFacts(c, contact, channel, i18n.locale, now)
  if (!actions.chat) return null
  return (
    <div className="flex flex-col gap-0.5 text-muted-foreground" data-testid="live-line">
      {path && (
        <span className="truncate" data-testid="live-page">
          {online ? <Trans>On {path}</Trans> : <Trans>Last on {path}</Trans>}
        </span>
      )}
      {device && <span data-testid="live-device">{device}</span>}
      {place && <span data-testid="live-place">{place}</span>}
    </div>
  )
}

export function Person() {
  const { c, name } = useCurrent()
  const { canManage } = useSession()
  const contact = useContact(c.contact_id)
  const [dialog, setDialog] = useState<"new" | "merge" | null>(null)
  const person = contact.data
  if (!person) return contact.isPending ? <Skeleton className="h-20 w-full" /> : <ErrorLine error={contact.error} />
  const emails = person.emails.filter((e) => e !== name)
  return (
    <section className="flex flex-col gap-2 text-small" data-testid="panel-person">
      <div className="min-w-0 pe-8">
        <h2 className="m-0 truncate text-heading font-semibold" dir="auto" data-testid="contact-sheet-name">
          {name}
        </h2>
        {emails.map((e) => (
          <p key={e} className="m-0 truncate text-fg2" title={e}>
            {e}
          </p>
        ))}
      </div>
      {person.blocked && (
        <p className="m-0 text-destructive">
          <Trans>Blocked</Trans>
        </p>
      )}
      <Seen contactId={person.id} />
      <Live />
      <DetailRows contact={person} />
      {person.inboxes.length > 1 && <ProductRows contact={person} />}
      <div className="-ms-2.5 flex flex-wrap">
        <Button
          variant="plain"
          size="bar-tall"
          render={<Link to={`/contacts/${person.id}`} />}
          data-testid="open-contact-page"
        >
          <Trans>Open in People</Trans>
        </Button>
        <Button variant="plain" size="bar-tall" onClick={() => setDialog("new")} data-testid="new-conversation-open">
          <Trans>New conversation</Trans>
        </Button>
        {canManage && (
          <Button variant="plain" size="bar-tall" onClick={() => setDialog("merge")} data-testid="merge-contact">
            <Trans>Merge…</Trans>
          </Button>
        )}
      </div>
      <Suspense fallback={null}>
        {dialog === "new" && (
          <NewConversationDialog contact={person} open onOpenChange={(open) => !open && setDialog(null)} />
        )}
        {dialog === "merge" && (
          <MergeContactDialog target={person} open onOpenChange={(open) => !open && setDialog(null)} />
        )}
      </Suspense>
    </section>
  )
}
