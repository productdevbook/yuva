import { Trans, useLingui } from "@lingui/react/macro"
import { MessagesSquareIcon } from "lucide-react"
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { useInboxAddress } from "@/features/inbox/address"
import { ConversationList } from "@/features/inbox/ConversationList"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useLatest } from "@/hooks/use-latest"
import { useMediaQuery } from "@/hooks/use-media-query"
import { autoOpen, useAutoOpened } from "@/lib/autoOpen"
import { useViewing } from "@/lib/realtime"

const DraftList = lazy(() => import("@/features/inbox/DraftList").then((m) => ({ default: m.DraftList })))
const MentionList = lazy(() => import("@/features/inbox/MentionList").then((m) => ({ default: m.MentionList })))
const NewMail = lazy(() => import("@/features/compose/NewMail").then((m) => ({ default: m.NewMail })))
const ConversationView = lazy(() =>
  import("@/features/conversation/ConversationView").then((m) => ({ default: m.ConversationView }))
)

export function InboxPage() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const address = useInboxAddress()
  const { id, view, href, params } = address
  const split = useMediaQuery("(min-width: 768px)")
  const [selecting, setSelecting] = useState(false)
  const rows = useRef<string[]>([])
  const spot = useRef(0)
  const idRef = useLatest(id)
  const here = useRef(false)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])
  const place = useCallback((at: number) => {
    if (at >= 0) spot.current = at
  }, [])
  const onRows = useCallback(
    (ids: string[]) => {
      rows.current = ids
      place(ids.indexOf(idRef.current ?? ""))
    },
    [idRef, place]
  )
  useEffect(() => place(rows.current.indexOf(id ?? "")), [id, place])
  useViewing(useAutoOpened() ? undefined : (id ?? undefined))
  const composing = params.has("new")
  const opened = !!id || composing
  const toList = () => void navigate(href())
  const next = () => {
    if (!here.current || idRef.current !== id) return
    const at = rows.current.indexOf(id ?? "")
    const to =
      at < 0
        ? (rows.current[spot.current] ?? rows.current[spot.current - 1])
        : (rows.current[at + 1] ?? rows.current[at - 1])
    void navigate(href({}, split && to !== id ? to : null), { state: autoOpen.state })
  }
  useHotkeys({ Escape: toList }, opened && !selecting && !split)
  const List =
    view === "mentions" ? MentionList : view === "drafts" || view === "suggested" ? DraftList : ConversationList
  return (
    <div className="flex min-h-0 flex-1">
      {(split || !opened) && (
        <section
          aria-label={t`Conversations`}
          className={split ? "flex min-h-0 w-80 shrink-0 flex-col border-e" : "flex min-h-0 min-w-0 flex-1 flex-col"}
        >
          <Suspense fallback={null}>
            <List key={view} address={address} split={split && !composing} onRows={onRows} onSelecting={setSelecting} />
          </Suspense>
        </section>
      )}
      {(split || opened) && (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Suspense fallback={null}>
            {composing ? (
              <NewMail key={params.get("draft") ?? "new"} address={address} onClose={toList} />
            ) : id ? (
              <ConversationView
                key={id}
                id={id}
                active={!selecting}
                back={split ? undefined : href()}
                onNext={next}
                onReturn={() => here.current && void navigate(href({}, id))}
                onLeave={toList}
              />
            ) : (
              <EmptyPage icon={<MessagesSquareIcon />} title={<Trans>No conversation is open</Trans>} />
            )}
          </Suspense>
        </div>
      )}
    </div>
  )
}
