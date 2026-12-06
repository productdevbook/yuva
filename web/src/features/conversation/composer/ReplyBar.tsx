import { lazy, Suspense, useState } from "react"

import { useAutoOpened } from "@/components/common/autoOpen"
import { useEnumText } from "@/components/common/text"
import type { Composer } from "@/features/conversation/composer/handle"
import { usePlaceholder } from "@/features/conversation/composer/placeholder"
import { Suggestion } from "@/features/conversation/composer/Suggestion"
import { useCurrent } from "@/features/conversation/current"
import { readDraft, useDraftRevision } from "@/features/conversation/drafts"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { isLetter } from "@/features/conversation/messages/rows"
import { isOwnDraft, isShownDraft } from "@/features/conversation/ownDraft"
import type { ThreadData } from "@/features/conversation/useThread"
import { useMediaQuery } from "@/hooks/use-media-query"
import type { Message } from "@/lib/api"
import { useSession } from "@/lib/session"

const load = () => import("@/features/conversation/composer/ReplyForm")
const ReplyForm = lazy(() => load().then((m) => ({ default: m.ReplyForm })))

function hasLocalDraft(id: string) {
  const d = readDraft(id)
  return !!d.body || d.files.length > 0 || d.articles.length > 0 || !!d.macro
}

export function ReplyBar({
  composer: { open: asked, bind, call, close },
  thread,
  ctx,
  fallback,
  onDiscard,
}: {
  composer: Composer
  thread: ThreadData
  ctx: ThreadContext
  fallback?: { to?: string }
  onDiscard: (m: Message) => void
}) {
  const { c, name, channel } = useCurrent()
  const text = useEnumText()
  const me = useSession().membership.member_id
  const revision = useDraftRevision(c.id)
  const fine = useMediaQuery("(pointer: fine)")
  const autoOpened = useAutoOpened()
  const placeholder = usePlaceholder(name, false, fallback)
  const [resumed] = useState(() => hasLocalDraft(c.id))
  const [kept, setKept] = useState(resumed)
  const { suggestion, emailTo, undeliverable } = thread
  const stored = thread.items.some((m) => isOwnDraft(m, me) && !isShownDraft(m, me))
  const open = asked || kept || stored || (revision > 0 && hasLocalDraft(c.id))
  if (open && !kept) setKept(true)
  const line = (
    <button
      type="button"
      onClick={() => call((h) => h.focus("message"))}
      onPointerEnter={() => void load()}
      onFocus={() => void load()}
      className="flex h-10 w-full min-w-0 items-center rounded-xl border border-input bg-card px-3 text-start text-reading text-muted-foreground outline-none hover:border-faint focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="reply-line"
    >
      <span className="truncate">{placeholder}</span>
    </button>
  )
  if (!open)
    return (
      <>
        {suggestion && !undeliverable && (
          <Suggestion
            m={suggestion}
            ctx={ctx}
            onUse={() => call((h) => h.takeSuggestion())}
            onDiscard={() => onDiscard(suggestion)}
          />
        )}
        {line}
      </>
    )
  return (
    <Suspense fallback={line}>
      <ReplyForm
        key={revision}
        ref={bind}
        ctx={ctx}
        emailTo={emailTo}
        undeliverable={undeliverable}
        suggestion={suggestion}
        latest={thread.shown.findLast(isLetter)}
        fallback={fallback}
        via={channel ? text.channel[channel.kind] : undefined}
        autoFocus={fine && !autoOpened && revision === 0 && resumed}
        onClose={() => {
          setKept(false)
          close()
        }}
      />
    </Suspense>
  )
}
