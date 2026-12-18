import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { PersonAvatar } from "@/components/PersonAvatar"
import { RowSkeletons } from "@/components/RowSkeletons"
import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { mergeLink, useDuplicates, type DuplicatePerson, type Pair } from "@/features/contact/pairs"
import { useSession } from "@/lib/session"

function Side({ contact }: { contact: DuplicatePerson }) {
  const { t } = useLingui()
  const name = contact.name || contact.email || t`Unnamed contact`
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <PersonAvatar name={name} />
      <span className="flex min-w-0 flex-col">
        <Link to={`/contacts/${contact.id}`} className="truncate font-medium hover:underline">
          {name}
        </Link>
        {contact.email && contact.email !== name && (
          <span className="truncate text-muted-foreground">{contact.email}</span>
        )}
      </span>
    </div>
  )
}

function PairRow({ pair, onDismiss }: { pair: Pair; onDismiss: () => void }) {
  return (
    <li className="flex flex-col gap-3 border-b py-3.5 text-sm last:border-b-0 md:flex-row md:items-center md:gap-6">
      <Side contact={pair.a} />
      <Side contact={pair.b} />
      <span className="text-muted-foreground md:w-36">
        {pair.reason === "same_external_id" ? <Trans>Same name and user id</Trans> : <Trans>Same name</Trans>}
      </span>
      <span className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          <Trans>Not the same</Trans>
        </Button>
        <LinkButton variant="outline" size="sm" to={mergeLink(pair.a, pair.b)}>
          <Trans>Merge…</Trans>
        </LinkButton>
      </span>
    </li>
  )
}

export function Duplicates() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { query, pairs, dismiss, incomplete } = useDuplicates()
  if (!canManage) return <EmptyPage title={<Trans>Only owners and admins can review duplicates</Trans>} />
  if (query.error && !query.data) return <ListError error={query.error} onRetry={() => void query.refetch()} />
  if (query.isPending) return <RowSkeletons count={4} />
  return (
    <section className="flex flex-col gap-3" aria-label={t`Duplicates`}>
      {pairs.length === 0 && incomplete ? (
        <EmptyPage
          title={<Trans>The search for duplicates took too long</Trans>}
          action={
            <Button variant="outline" onClick={() => void query.refetch()}>
              <Trans>Try again</Trans>
            </Button>
          }
        />
      ) : pairs.length === 0 ? (
        <EmptyPage title={<Trans>Nobody looks like a duplicate</Trans>} />
      ) : (
        <ul>
          {pairs.map((p) => (
            <PairRow key={p.key} pair={p} onDismiss={() => dismiss(p)} />
          ))}
        </ul>
      )}
      {query.hasNextPage && (
        <Button
          variant="ghost"
          className="mx-auto"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          <Trans>Show more duplicates</Trans>
        </Button>
      )}
    </section>
  )
}
