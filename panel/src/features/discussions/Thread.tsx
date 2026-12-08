import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useRef, useState } from "react"

import { Composer } from "@/features/discussions/Composer"
import { THREAD_KEYS } from "@/features/discussions/keys"
import { mayAnswer, Post, type PostActions } from "@/features/discussions/Post"
import { openingPost, orderPosts } from "@/features/discussions/posts"
import { useAnswer } from "@/features/discussions/queries"
import { useModeration } from "@/features/discussions/useModeration"
import type { DiscussionDetail, DiscussionPost } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { usePageActions } from "@/lib/pageActions"
import { toast } from "@/lib/toast"

export function Thread({ discussion: d, posts }: Pick<DiscussionDetail, "discussion" | "posts">) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const answer = useAnswer(d.id)
  const moderation = useModeration()
  const [to, setTo] = useState<DiscussionPost | null>(null)
  const [cursor, setCursor] = useState(-1)
  const input = useRef<HTMLTextAreaElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const all = [openingPost(d), ...orderPosts(posts)]
  const at = all[Math.max(cursor, 0)] ?? all[0]
  useEffect(() => {
    if (cursor >= 0) list.current?.children[cursor]?.scrollIntoView({ block: "nearest" })
  }, [cursor])
  const write = (p: DiscussionPost | null) => {
    setTo(p)
    requestAnimationFrame(() => input.current?.focus())
  }
  const actions: PostActions = {
    reply: (p) => write(p.opening ? null : (all.find((x) => x.id === p.parent_post_id) ?? p)),
    answer:
      d.kind === "idea"
        ? undefined
        : (p) => {
            if (!mayAnswer(p)) return
            answer.mutate(p.accepted ? null : p.id, {
              onSuccess: () => void toast(p.accepted ? t`Answer cleared` : t`Marked as the answer`),
              onError: (e) => void toast(errorText(e)),
            })
          },
    moderate: moderation.act,
  }
  usePageActions({
    title: t`Discussion`,
    actions: [
      {
        id: "post-next",
        label: t`Next post`,
        keys: THREAD_KEYS.next,
        run: () => setCursor((i) => Math.min(all.length - 1, i + 1)),
      },
      {
        id: "post-previous",
        label: t`Previous post`,
        keys: THREAD_KEYS.previous,
        run: () => setCursor((i) => Math.max(0, i - 1)),
      },
      { id: "thread-reply", label: t`Reply`, keys: THREAD_KEYS.reply, run: () => write(null) },
      {
        id: "post-reply",
        label: t`Reply to the post under the cursor`,
        keys: THREAD_KEYS.replyTo,
        run: () => actions.reply?.(at),
      },
      ...(d.kind !== "idea"
        ? [
            {
              id: "post-answer",
              label: t`Mark the post as the answer, or clear it`,
              keys: THREAD_KEYS.answer,
              run: () => actions.answer?.(at),
            },
          ]
        : []),
      {
        id: "post-approve",
        label: t`Approve or show the post`,
        keys: THREAD_KEYS.approve,
        run: () => actions.moderate(at, "published"),
      },
      { id: "post-hide", label: t`Hide the post`, keys: THREAD_KEYS.hide, run: () => actions.moderate(at, "hidden") },
      {
        id: "post-spam",
        label: t`Mark the post as spam`,
        keys: THREAD_KEYS.spam,
        run: () => actions.moderate(at, "spam"),
      },
    ],
  })
  return (
    <div className="flex flex-col gap-4">
      <div ref={list} className="flex flex-col gap-4">
        {all.map((p, i) => (
          <Post key={p.id} post={p} current={i === cursor} actions={actions} />
        ))}
      </div>
      {posts.length === 0 && (
        <p className="text-sm text-muted-foreground">
          <Trans>No replies yet.</Trans>
        </p>
      )}
      <div className="md:ms-11">
        <Composer d={d} to={to} onClear={() => setTo(null)} input={input} />
      </div>
      {moderation.dialog}
    </div>
  )
}
