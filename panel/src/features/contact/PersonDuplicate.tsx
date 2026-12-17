import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { GitMergeIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { usePersonName } from "@/features/contact/name"
import { useDuplicates, type Pair } from "@/features/contact/pairs"
import { useContact } from "@/features/contact/queries"
import type { Contact } from "@/lib/api"
import { formatDate } from "@/lib/format"

export function PersonDuplicate({ contact }: { contact: Contact }) {
  const { pairs, dismiss } = useDuplicates()
  const pair = pairs.find((p) => p.a.id === contact.id || p.b.id === contact.id)
  if (!pair) return null
  return <Banner contact={contact} pair={pair} onDismiss={() => dismiss(pair)} />
}

function Banner({ contact, pair, onDismiss }: { contact: Contact; pair: Pair; onDismiss: () => void }) {
  const { i18n } = useLingui()
  const name = usePersonName()
  const other = useContact(pair.a.id === contact.id ? pair.b.id : pair.a.id).data
  if (!other) return null
  const person = name(other)
  const where = other.inboxes.map((i) => i.name).join(", ")
  const address = other.emails[0]
  const since = formatDate(other.created_at, i18n.locale)
  const conversations = other.activity?.conversations ?? 0
  const lists = other.list_ids?.length ?? 0
  return (
    <section className="overflow-hidden rounded-lg border border-warn/40 bg-warn/5 text-sm">
      <div className="flex gap-3 p-4">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-warn/15 text-warn">
          <GitMergeIcon className="size-4" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-medium">
            <Trans>
              There is another{" "}
              <Link to={`/contacts/${other.id}`} className="underline underline-offset-4">
                {person}
              </Link>
              . Are they the same person?
            </Trans>
          </h2>
          <p className="text-muted-foreground">
            {where && address ? (
              <Trans>
                In {where} with {address}, since {since}.
              </Trans>
            ) : (
              <Trans>Known since {since}.</Trans>
            )}{" "}
            <Plural value={conversations} _0="No conversations." one="# conversation." other="# conversations." />{" "}
            {lists > 0 && (
              <>
                <Plural value={lists} one="# list subscription." other="# list subscriptions." />{" "}
              </>
            )}
            <Trans>Merging brings everything to one person and deletes the other entry.</Trans>
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-warn/30 px-4 py-2.5">
        <p className="min-w-0 flex-1 text-muted-foreground">
          {pair.reason === "same_external_id" ? (
            <Trans>Asked because they have the same name and the same user id in two products.</Trans>
          ) : (
            <Trans>Asked because they have the same name.</Trans>
          )}
        </p>
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          <Trans>Not the same</Trans>
        </Button>
        <LinkButton variant="outline" size="sm" to={`/contacts/${contact.id}/merge/${other.id}`}>
          <GitMergeIcon data-icon="inline-start" />
          <Trans>Merge…</Trans>
        </LinkButton>
      </div>
    </section>
  )
}
