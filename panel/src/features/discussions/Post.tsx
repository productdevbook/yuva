import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, ChevronUpIcon, CircleCheckIcon, EllipsisIcon, ReplyIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { MailHtml } from "@/components/mail/MailHtml"
import { MenuButton } from "@/components/MenuButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuShortcut } from "@/components/ui/dropdown-menu"
import { PostState } from "@/features/discussions/DiscussionState"
import { THREAD_KEYS } from "@/features/discussions/keys"
import { useAuthorName } from "@/features/discussions/text"
import type { DiscussionPost } from "@/lib/api"
import { formatDateTime, formatShort } from "@/lib/format"
import { keyLabel } from "@/lib/shortcuts"
import { cn } from "@/lib/utils"

export type PostActions = {
  reply?: (p: DiscussionPost) => void
  answer?: (p: DiscussionPost) => void
  moderate: (p: DiscussionPost, to: "published" | "hidden" | "spam") => void
}

export const mayAnswer = (p: DiscussionPost) => !p.opening && !p.parent_post_id && p.state === "published" && !p.deleted

export function Post({
  post,
  current,
  actions,
  context,
}: {
  post: DiscussionPost
  current: boolean
  actions: PostActions
  context?: React.ReactNode
}) {
  const { t, i18n } = useLingui()
  const name = useAuthorName()(post.author)
  const { contact_id, kind, deleted } = post.author
  const votes = new Intl.NumberFormat(i18n.locale).format(post.votes)
  const items: [label: string, key: string, run: () => void, destructive?: boolean][] = []
  if (actions.answer && mayAnswer(post))
    items.push([
      post.accepted ? t`Clear the answer` : t`Mark as answer`,
      THREAD_KEYS.answer,
      () => actions.answer?.(post),
    ])
  if (post.state === "hidden") items.push([t`Show`, THREAD_KEYS.approve, () => actions.moderate(post, "published")])
  else items.push([t`Hide`, THREAD_KEYS.hide, () => actions.moderate(post, "hidden")])
  if (kind !== "member" && !post.deleted)
    items.push([t`Mark as spam`, THREAD_KEYS.spam, () => actions.moderate(post, "spam"), true])
  const team = kind === "member" && !deleted
  const pending = post.state === "pending"
  return (
    <article
      data-post-id={post.id}
      aria-current={current || undefined}
      className={cn("flex scroll-mt-16 gap-3", post.parent_post_id && "ms-6 md:ms-11")}
    >
      <PersonAvatar name={name} size="sm" />
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border",
          post.accepted && "border-good/60 ring-1 ring-good/30",
          pending && "border-dashed border-warn/60",
          current && "ring-2 ring-ring/40"
        )}
      >
        <header
          className={cn(
            "flex min-h-10 flex-wrap items-center gap-x-2 gap-y-1 border-b bg-band px-3 py-1.5 text-sm",
            team && "bg-team-head",
            pending && "bg-warn/5"
          )}
        >
          {post.accepted && (
            <Badge variant="outline" className="border-good/40 bg-background text-good">
              <CircleCheckIcon />
              <Trans>Accepted answer</Trans>
            </Badge>
          )}
          {kind === "reader" && contact_id && !deleted ? (
            <Link to={`/contacts/${contact_id}`} className="font-medium underline-offset-4 hover:underline">
              {name}
            </Link>
          ) : (
            <span className="font-medium">{name}</span>
          )}
          <span className="text-muted-foreground">
            {post.opening ? <Trans>asked</Trans> : <Trans>replied</Trans>} ·{" "}
            <time dateTime={post.created_at} title={formatDateTime(post.created_at, i18n.locale)}>
              {formatShort(post.created_at, i18n.locale)}
            </time>
            {post.edited_at && (
              <>
                {" · "}
                <Trans>edited</Trans>
              </>
            )}
          </span>
          <span className="ms-auto flex items-center gap-1">
            <PostState state={post.state} />
            {!deleted && (
              <Badge variant="outline" className={cn("bg-background", team && "border-primary/30 text-primary")}>
                {team ? <Trans>Team</Trans> : <Trans>Reader</Trans>}
              </Badge>
            )}
            <MenuButton
              button={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label={t`More for ${name}`}
                >
                  <EllipsisIcon />
                </Button>
              }
            >
              <DropdownMenuGroup>
                {items.map(([label, key, run, destructive]) => (
                  <DropdownMenuItem key={label} variant={destructive ? "destructive" : undefined} onClick={run}>
                    {label}
                    <DropdownMenuShortcut>{keyLabel(key).join("")}</DropdownMenuShortcut>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </MenuButton>
          </span>
        </header>
        <div className="flex flex-col gap-2 px-4 py-3">
          {context}
          {post.deleted ? (
            <p className="text-sm text-muted-foreground">
              <Trans>Deleted by its author.</Trans>
            </p>
          ) : (
            <MailHtml html={post.body_html} images heightKey={post.id} />
          )}
        </div>
        <footer className="flex flex-wrap items-center gap-1 px-3 pb-2">
          {pending ? (
            <>
              <Button
                variant="outline"
                size="sm"
                title={`${t`Approve`} (${THREAD_KEYS.approve})`}
                onClick={() => actions.moderate(post, "published")}
              >
                <CheckIcon data-icon="inline-start" />
                <Trans>Approve</Trans>
              </Button>
              <Button variant="outline" size="sm" onClick={() => actions.moderate(post, "hidden")}>
                <Trans>Hide</Trans>
              </Button>
              {kind !== "member" && (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-late"
                  onClick={() => actions.moderate(post, "spam")}
                >
                  <Trans>Mark as spam</Trans>
                </Button>
              )}
            </>
          ) : (
            <>
              <span
                title={t`${votes} votes`}
                className={cn(
                  "flex h-7 items-center gap-1 rounded-md border px-2 text-xs tabular-nums",
                  post.accepted && "border-primary/30 text-primary"
                )}
              >
                <ChevronUpIcon aria-hidden className="size-3.5" />
                {votes}
              </span>
              {actions.reply && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  title={`${t`Reply`} (${THREAD_KEYS.replyTo})`}
                  onClick={() => actions.reply?.(post)}
                >
                  <ReplyIcon data-icon="inline-start" />
                  <Trans>Reply</Trans>
                </Button>
              )}
              {actions.answer && mayAnswer(post) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={() => actions.answer?.(post)}
                >
                  {post.accepted ? <Trans>Clear the answer</Trans> : <Trans>Mark as answer</Trans>}
                </Button>
              )}
            </>
          )}
        </footer>
      </div>
    </article>
  )
}
