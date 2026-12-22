import { useState } from "react"

import type { Composer } from "@/features/conversation/composer/handle"
import { ReplyForm } from "@/features/conversation/composer/ReplyForm"
import { useCurrent } from "@/features/conversation/current"
import { readDraft, useDraftKey, useDraftRevision } from "@/features/conversation/drafts"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { isLetter } from "@/features/conversation/messages/rows"
import type { ThreadData } from "@/features/conversation/useThread"
import { useMediaQuery } from "@/hooks/use-media-query"
import { useAutoOpened } from "@/lib/autoOpen"

function hasLocalDraft(key: string) {
  const d = readDraft(key)
  return !!d.body || d.files.length > 0 || d.savedFiles.length > 0 || d.articles.length > 0 || !!d.macro
}

export function ReplyBar({
  composer: { bind },
  thread,
  ctx,
  fallback,
}: {
  composer: Composer
  thread: ThreadData
  ctx: ThreadContext
  fallback?: { to?: string }
}) {
  const { c } = useCurrent()
  const revision = useDraftRevision(c.id)
  const fine = useMediaQuery("(pointer: fine)")
  const autoOpened = useAutoOpened()
  const key = useDraftKey(c.id)
  const [resumed] = useState(() => hasLocalDraft(key))
  const letters = thread.shown.filter(isLetter)
  return (
    <ReplyForm
      key={revision}
      ref={bind}
      ctx={ctx}
      emailTo={thread.emailTo}
      undeliverable={thread.undeliverable}
      suggestion={thread.suggestion}
      items={thread.messages.data && thread.items}
      lastMail={thread.lastMail}
      latest={letters.at(-1)}
      letters={letters}
      whole={!thread.messages.hasNextPage}
      fallback={fallback}
      autoFocus={fine && !autoOpened && revision === 0 && resumed}
    />
  )
}
