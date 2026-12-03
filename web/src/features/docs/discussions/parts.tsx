import { Trans, useLingui } from "@lingui/react/macro"
import {
  ArrowBigUpIcon,
  CircleCheckIcon,
  CircleDotIcon,
  EyeOffIcon,
  HourglassIcon,
  LockIcon,
  MessageSquareIcon,
} from "lucide-react"
import { Link, useNavigate } from "react-router"

import { Dot, toast, useConfirm } from "@/components/common"
import { ListRow } from "@/components/common/ListRow"
import { ToneChip } from "@/components/common/ToneChip"
import { useAuthorName } from "@/components/common/DiscussionAuthor"
import { formatShort, useErrorText } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { pageLabel } from "@/features/docs/PageContext"
import { threadLink, useModerate, type Moderation } from "@/features/docs/discussions/queries"
import type { Discussion, DiscussionAuthor, DiscussionPost } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

export function AuthorName({ author, className }: { author: DiscussionAuthor; className?: string }) {
  const name = useAuthorName()(author)
  const cls = cn("min-w-0 truncate font-medium", author.deleted && "text-faint italic", className)
  if (author.kind === "reader" && author.contact_id && !author.deleted)
    return (
      <Link to={`/contacts/${author.contact_id}`} className={cn(cls, "hover:underline")} data-testid="post-author">
        {name}
      </Link>
    )
  return (
    <span className={cls} data-testid="post-author">
      {name}
    </span>
  )
}

export function TeamTag() {
  return (
    <ToneChip tone="raise">
      <Trans>Team</Trans>
    </ToneChip>
  )
}

export function StateTag({ state }: { state: DiscussionPost["state"] }) {
  if (state === "published") return null
  return state === "pending" ? (
    <ToneChip tone="warn" testId="state-pending">
      <span className="inline-flex items-center gap-1">
        <HourglassIcon aria-hidden className="size-3" />
        <Trans>Waiting for approval</Trans>
      </span>
    </ToneChip>
  ) : (
    <ToneChip tone="quiet" testId="state-hidden">
      <span className="inline-flex items-center gap-1">
        <EyeOffIcon aria-hidden className="size-3" />
        <Trans>Hidden</Trans>
      </span>
    </ToneChip>
  )
}

function ThreadIcon({ d, className }: { d: Discussion; className?: string }) {
  const { t } = useLingui()
  const [Icon, tone, label] =
    d.state === "hidden"
      ? [EyeOffIcon, "text-faint", t`Hidden`]
      : d.state === "pending"
        ? [HourglassIcon, "text-warn", t`Waiting for approval`]
        : d.answer_post_id
          ? [CircleCheckIcon, "text-ok", t`Answered`]
          : d.locked
            ? [LockIcon, "text-faint", t`Locked`]
            : [CircleDotIcon, "text-brand", t`Unanswered`]
  return (
    <span title={label} className={cn("shrink-0", tone, className)}>
      <Icon className="size-4" />
      <span className="sr-only">{label}</span>
    </span>
  )
}

export function ThreadTags({ d }: { d: Discussion }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {d.state === "published" &&
        d.kind !== "idea" &&
        (d.answer_post_id ? (
          <ToneChip tone="ok" testId="thread-answered">
            <span className="inline-flex items-center gap-1">
              <CircleCheckIcon aria-hidden className="size-3" />
              <Trans>Answered</Trans>
            </span>
          </ToneChip>
        ) : (
          <ToneChip tone="brand" testId="thread-unanswered">
            <span className="inline-flex items-center gap-1">
              <CircleDotIcon aria-hidden className="size-3" />
              <Trans>Unanswered</Trans>
            </span>
          </ToneChip>
        ))}
      <StateTag state={d.state} />
      {d.locked && (
        <ToneChip tone="quiet" testId="thread-locked">
          <span className="inline-flex items-center gap-1">
            <LockIcon aria-hidden className="size-3" />
            <Trans>Locked</Trans>
          </span>
        </ToneChip>
      )}
    </span>
  )
}

export function PostBody({ post, className }: { post: { body_html: string; deleted?: boolean }; className?: string }) {
  if (post.deleted)
    return (
      <p className={cn("text-body text-faint italic", className)}>
        <Trans>Deleted by its author.</Trans>
      </p>
    )
  return (
    <div
      className={cn("rich-text text-reading", className)}
      dangerouslySetInnerHTML={{ __html: post.body_html }}
      onClick={(e) => {
        const a = (e.target as HTMLElement).closest("a")
        if (!a?.href) return
        e.preventDefault()
        window.open(a.href, "_blank", "noopener,noreferrer")
      }}
      data-testid="post-body"
    />
  )
}

function Count({
  n,
  icon: Icon,
  label,
}: {
  n: number
  icon: React.ComponentType<{ className?: string }>
  label: string
}) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 tabular-nums", n === 0 && "opacity-45")} title={label}>
      <Icon className="size-3.5" />
      <span className="sr-only">{label}</span>
      <span aria-hidden>{n}</span>
    </span>
  )
}

export function ThreadRow({
  d,
  cursor,
  showPage,
  from,
  to,
  current,
  check,
}: {
  d: Discussion
  cursor: boolean
  showPage: boolean
  from?: string
  to?: string
  current?: boolean
  check?: { checked: boolean; selecting: boolean; onToggle: (range: boolean) => void }
}) {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const authorName = useAuthorName()(d.author)
  const inboxes = useInboxes().data ?? []
  const inbox = inboxes.length > 1 ? inboxes.find((i) => i.id === d.inbox_id) : undefined
  const fmt = new Intl.NumberFormat(i18n.locale)
  const [votes, replies, pending] = [d.votes, d.reply_count, d.pending_posts ?? 0].map((n) => fmt.format(n))
  const when = formatShort(d.last_activity_at, i18n.locale)
  return (
    <ListRow
      rowId={d.id}
      cursor={cursor}
      current={current}
      onClick={() =>
        check?.selecting
          ? check.onToggle(false)
          : navigate(to ?? threadLink(d.id), { state: from ? { from } : undefined })
      }
      check={check && { ...check, name: d.title }}
      testId="thread-row"
      icon={<ThreadIcon d={d} />}
      title={<span className={cn(d.state === "hidden" && "text-muted-foreground")}>{d.title}</span>}
      secondary={
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {inbox && <Dot color={inbox.branding.color} className="size-1.75 shrink-0 rounded-xs" />}
          {showPage ? <span dir="ltr">{pageLabel(d.page, d.page_title)}</span> : <Trans>Started by {authorName}</Trans>}
        </span>
      }
      labels={
        (d.pending_posts ?? 0) > 0 && (
          <span
            className="inline-flex items-center gap-1 text-caption font-medium text-warn tabular-nums"
            title={t`${pending} waiting for approval`}
            data-testid="thread-pending"
          >
            <HourglassIcon aria-hidden className="size-3.5" />
            {pending}
          </span>
        )
      }
      meta={
        <span className="flex items-center gap-2.5">
          <Count n={d.votes} icon={ArrowBigUpIcon} label={t`${votes} votes`} />
          <Count n={d.reply_count} icon={MessageSquareIcon} label={t`${replies} replies`} />
        </span>
      }
      date={<time dateTime={d.last_activity_at}>{when}</time>}
    />
  )
}

export function LoadMore({
  list,
}: {
  list: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown }
}) {
  if (!list.hasNextPage) return null
  return (
    <div className="px-4 py-3 phone:px-3">
      <Button variant="line" size="bar" onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage}>
        <Trans>Load more</Trans>
      </Button>
    </div>
  )
}

export function useModeration() {
  const { t } = useLingui()
  const errorText = useErrorText()
  const moderate = useModerate()
  const [confirm, dialog] = useConfirm()
  const done: Record<Moderation, string> = {
    published: t`Approved`,
    hidden: t`Hidden`,
    spam: t`Marked as spam`,
  }
  const run = (post: DiscussionPost, to: Moderation) =>
    moderate.mutate({ postId: post.id, to }, { onSuccess: () => toast(done[to]), onError: (e) => toast(errorText(e)) })
  const act = (post: DiscussionPost, to: Moderation) => {
    if (to === "published" && post.state === "published") return
    if (to === "hidden" && post.state === "hidden") return
    if (to === "spam") {
      if (post.author.kind === "member") return
      confirm({
        title: <Trans>Mark this post as spam?</Trans>,
        description: (
          <Trans>
            It is hidden with every other post of its author still waiting for approval, and their later posts always
            wait for a member.
          </Trans>
        ),
        confirm: <Trans>Mark as spam</Trans>,
        run: () => run(post, "spam"),
      })
      return
    }
    run(post, to)
  }
  return { act, dialog, pending: moderate.isPending }
}
