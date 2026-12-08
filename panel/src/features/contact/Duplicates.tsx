import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { PersonAvatar } from "@/components/PersonAvatar"
import { RowSkeletons } from "@/components/RowSkeletons"
import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { mergeLink, useDuplicates, type Pair } from "@/features/contact/pairs"
import { usePersonName } from "@/features/contact/name"
import type { Contact } from "@/lib/api"
import { useSession } from "@/lib/session"

function Side({ contact }: { contact: Contact }) {
  const name = usePersonName()(contact)
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <PersonAvatar name={name} />
      <span className="flex min-w-0 flex-col">
        <Link to={`/contacts/${contact.id}`} className="truncate font-medium hover:underline">
          {name}
        </Link>
        <span className="truncate text-muted-foreground">
          {[contact.emails[0], contact.inboxes.map((i) => i.name).join(", ")].filter(Boolean).join(" · ")}
        </span>
      </span>
    </div>
  )
}

function PairRow({ pair, onDismiss }: { pair: Pair; onDismiss: () => void }) {
  const { canManage } = useSession()
  return (
    <li className="flex flex-col gap-3 border-b py-3.5 text-sm last:border-b-0 md:flex-row md:items-center md:gap-6">
      <Side contact={pair.a} />
      <Side contact={pair.b} />
      <span className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          <Trans>Not the same</Trans>
        </Button>
        {canManage && (
          <LinkButton variant="outline" size="sm" to={mergeLink(pair.a, pair.b)}>
            <Trans>Merge…</Trans>
          </LinkButton>
        )}
      </span>
    </li>
  )
}

export function Duplicates() {
  const { t } = useLingui()
  const { query, pairs, dismiss } = useDuplicates()
  if (query.error && !query.data) return <ListError error={query.error} onRetry={() => void query.refetch()} />
  if (query.isPending) return <RowSkeletons count={4} />
  return (
    <section className="flex flex-col gap-3" aria-label={t`Duplicates`}>
      {pairs.length === 0 ? (
        <EmptyPage title={<Trans>Nobody looks like a duplicate</Trans>} />
      ) : (
        <ul>
          {pairs.map((p) => (
            <PairRow key={p.key} pair={p} onDismiss={() => dismiss(p.key)} />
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
          <Trans>Look through more people</Trans>
        </Button>
      )}
    </section>
  )
}
