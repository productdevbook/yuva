import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useVoters } from "@/features/discussions/queries"
import { formatDate } from "@/lib/format"

export function Voters({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, i18n } = useLingui()
  const query = useVoters(id)
  const items = query.data?.pages.flatMap((p) => p.items) ?? []
  const others = query.data?.pages[0]?.others ?? 0
  return (
    <PanelDialog title={<Trans>Who voted</Trans>} onClose={onClose}>
      <ErrorAlert error={query.error} />
      {query.isPending && <Skeleton className="h-24 w-full" />}
      {query.data && items.length === 0 && others === 0 && (
        <p className="text-sm text-muted-foreground">
          <Trans>Nobody voted yet.</Trans>
        </p>
      )}
      <ul aria-label={t`Voters`} className="flex max-h-[50vh] flex-col overflow-auto">
        {items.map((v) => (
          <li key={v.contact_id} className="flex items-center gap-2 py-1.5 text-sm">
            <PersonAvatar name={v.name} size="sm" />
            <Link to={`/contacts/${v.contact_id}`} className="min-w-0 flex-1 truncate hover:underline">
              {v.name || <Trans>Unnamed contact</Trans>}
            </Link>
            <time dateTime={v.voted_at} className="text-xs text-muted-foreground">
              {formatDate(v.voted_at, i18n.locale)}
            </time>
          </li>
        ))}
      </ul>
      {others > 0 && (
        <p className="text-sm text-muted-foreground">
          <Plural value={others} one="and # more vote" other="and # more votes" />
        </p>
      )}
      <DialogFooter>
        {query.hasNextPage && (
          <Button variant="outline" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
            <Trans>Show more</Trans>
          </Button>
        )}
        <Button onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}
