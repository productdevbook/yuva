import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { THREAD_KEYS } from "@/features/discussions/keys"
import { Post } from "@/features/discussions/Post"
import { useQueue, type Moderation } from "@/features/discussions/queries"
import { pageLabel } from "@/features/discussions/text"
import { useModeration } from "@/features/discussions/useModeration"
import type { DocsScope } from "@/features/docs/queries"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useGo } from "@/features/public/useGo"
import { useRows } from "@/hooks/use-rows"
import type { Discussion } from "@/lib/api"
import { usePageActions } from "@/lib/pageActions"

export function Queue({ scope }: { scope: DocsScope }) {
  const { t } = useLingui()
  const { at } = useGo()
  const query = useQueue({ inbox_id: scope.inboxId || undefined, site: scope.site || undefined })
  const moderation = useModeration()
  const rows = (query.data?.pages.flatMap((p) => p.items) ?? []).map((x) => ({ id: x.post.id, ...x }))
  const thread = (d: Discussion) => at(d.kind === "idea" ? `/board/ideas/${d.id}` : `/docs/discussions/${d.id}`)
  const title = t`Waiting for approval`
  const { cursorId } = useRows({ title, rows, to: (x) => thread(x.discussion) })
  const act = (to: Moderation) => {
    const row = rows.find((x) => x.id === cursorId)
    if (row) moderation.act(row.post, to)
  }
  usePageActions({
    title,
    actions: [
      { id: "queue-approve", label: t`Approve`, keys: THREAD_KEYS.approve, run: () => act("published") },
      { id: "queue-hide", label: t`Hide`, keys: THREAD_KEYS.hide, run: () => act("hidden") },
      { id: "queue-spam", label: t`Mark as spam`, keys: THREAD_KEYS.spam, run: () => act("spam") },
    ],
  })
  if (query.isPending) return <RowSkeletons />
  if (query.error && rows.length === 0) return <ListError error={query.error} onRetry={() => void query.refetch()} />
  if (rows.length === 0) return <EmptyPage title={<Trans>Nothing is waiting for approval.</Trans>} />
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {rows.map(({ id, post, discussion: d }) => (
        <div key={id} data-row-id={id}>
          <Post
            post={post}
            current={cursorId === id}
            actions={{ moderate: moderation.act }}
            context={
              <p className="text-sm text-muted-foreground" dir="auto">
                <Link to={thread(d)} className="underline underline-offset-4">
                  {d.title}
                </Link>
                {d.page && ` · ${pageLabel(d.page, d.page_title)}`}
              </p>
            }
          />
        </div>
      ))}
      <MoreButton query={query} />
      {moderation.dialog}
    </div>
  )
}
