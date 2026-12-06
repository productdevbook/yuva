import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, EllipsisIcon } from "lucide-react"
import { Link } from "react-router"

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
  return (
    <article
      data-post-id={post.id}
      aria-current={current || undefined}
      className={cn(
        "flex scroll-mt-4 gap-3 rounded-lg p-3",
        post.parent_post_id && "ms-11",
        post.accepted && "border",
        current && "bg-muted/50"
      )}
    >
      <PersonAvatar name={name} size="sm" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <header className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {kind === "reader" && contact_id && !deleted ? (
            <Link to={`/contacts/${contact_id}`} className="font-medium underline-offset-4 hover:underline">
              {name}
            </Link>
          ) : (
            <span className="font-medium">{name}</span>
          )}
          {kind === "member" && !deleted && (
            <Badge variant="secondary">
              <Trans>Team</Trans>
            </Badge>
          )}
          <time
            dateTime={post.created_at}
            title={formatDateTime(post.created_at, i18n.locale)}
            className="text-muted-foreground"
          >
            {formatShort(post.created_at, i18n.locale)}
          </time>
          {post.edited_at && (
            <span className="text-muted-foreground">
              <Trans>edited</Trans>
            </span>
          )}
          {post.accepted && (
            <Badge variant="outline">
              <CircleCheckIcon className="text-good" />
              <Trans>Accepted answer</Trans>
            </Badge>
          )}
          <PostState state={post.state} />
          {post.votes > 0 && <span className="text-muted-foreground tabular-nums">{t`${votes} votes`}</span>}
        </header>
        {context}
        {post.deleted ? (
          <p className="text-sm text-muted-foreground">
            <Trans>Deleted by its author.</Trans>
          </p>
        ) : (
          <MailHtml html={post.body_html} images heightKey={post.id} />
        )}
        <footer className="-ms-2.5 flex flex-wrap items-center gap-1">
          {post.state === "pending" && (
            <Button
              variant="outline"
              size="sm"
              className="ms-2.5"
              title={`${t`Approve`} (${THREAD_KEYS.approve})`}
              onClick={() => actions.moderate(post, "published")}
            >
              <Trans>Approve</Trans>
            </Button>
          )}
          {actions.reply && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              title={`${t`Reply`} (${THREAD_KEYS.replyTo})`}
              onClick={() => actions.reply?.(post)}
            >
              <Trans>Reply</Trans>
            </Button>
          )}
          <MenuButton
            button={
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={t`More for ${name}`}>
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
        </footer>
      </div>
    </article>
  )
}
