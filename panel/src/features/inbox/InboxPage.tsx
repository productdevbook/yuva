import { useLingui } from "@lingui/react/macro"
import { PanelLeftIcon } from "lucide-react"
import { Suspense, useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { IconButton } from "@/components/IconButton"
import { useInboxAddress } from "@/features/inbox/address"
import { AwayNotices } from "@/features/inbox/AwayNotices"
import { ConversationList } from "@/features/inbox/ConversationList"
import { InboxNav } from "@/features/inbox/InboxNav"
import { useNavFolded } from "@/features/inbox/useNavFolded"
import { useListName } from "@/features/inbox/viewNames"
import { useViewActions } from "@/features/inbox/views/useViewActions"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useLatest } from "@/hooks/use-latest"
import { useMediaQuery } from "@/hooks/use-media-query"
import { autoOpen, useAutoOpened } from "@/lib/autoOpen"
import { lazy } from "@/lib/lazy"
import { useViewing } from "@/lib/realtime"

const DraftList = lazy(() => import("@/features/inbox/DraftList").then((m) => ({ default: m.DraftList })))
const SuggestedDrafts = lazy(() =>
  import("@/features/inbox/drafts/SuggestedDrafts").then((m) => ({ default: m.SuggestedDrafts }))
)
const MentionList = lazy(() => import("@/features/inbox/MentionList").then((m) => ({ default: m.MentionList })))
const NewMail = lazy(() => import("@/features/compose/NewMail").then((m) => ({ default: m.NewMail })))
const ConversationView = lazy(() =>
  import("@/features/conversation/ConversationView").then((m) => ({ default: m.ConversationView }))
)

export function InboxPage() {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const address = useInboxAddress()
  const { id, view, href, params } = address
  const views = useViewActions(address)
  const [folded, setFolded] = useNavFolded()
  const wide = useMediaQuery("(min-width: 1280px)")
  const [selecting, setSelecting] = useState(false)
  const rows = useRef<string[]>([])
  const [ids, setIds] = useState<string[]>([])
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
      setIds(ids)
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
    void navigate(href({}, to !== id ? to : null), autoOpen)
  }
  useHotkeys({ Escape: toList }, opened && !selecting)
  const listName = useListName(address)
  const at = ids.indexOf(id ?? "")
  const step = (d: number) => {
    const to = ids[at + d]
    return to ? () => void navigate(href({}, to)) : undefined
  }
  const listPlace = at >= 0 ? { at, total: ids.length, prev: step(-1), next: step(1) } : undefined
  const List =
    view === "mentions"
      ? MentionList
      : view === "drafts"
        ? DraftList
        : view === "suggested"
          ? SuggestedDrafts
          : ConversationList
  const pane = wide && !!id && !composing
  if (opened)
    return (
      <div className="flex min-h-0 min-w-0 flex-1">
        {pane && (
          <section
            aria-label={t`Conversations`}
            className="@container flex w-[380px] shrink-0 flex-col gap-4 overflow-y-auto border-e bg-ground p-4"
          >
            <Suspense fallback={null}>
              <List key={view} address={address} views={views} split onRows={onRows} onSelecting={setSelecting} />
            </Suspense>
          </section>
        )}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Suspense fallback={null}>
            {composing ? (
              <NewMail key={params.get("draft") ?? "new"} address={address} onClose={toList} />
            ) : (
              id && (
                <ConversationView
                  key={id}
                  id={id}
                  active={!selecting}
                  back={href()}
                  place={listName}
                  list={listPlace}
                  onNext={next}
                  onReturn={() => here.current && void navigate(href({}, id))}
                  onLeave={toList}
                />
              )
            )}
          </Suspense>
        </div>
        {pane && views.dialogs}
      </div>
    )
  const unfold = folded && (
    <IconButton label={t`Show the side menu`} size="icon" className="max-lg:hidden" onClick={() => setFolded(false)}>
      <PanelLeftIcon />
    </IconButton>
  )
  return (
    <div className="flex min-w-0 flex-1">
      {!folded && (
        <aside className="w-64 shrink-0 border-e p-4 max-lg:hidden">
          <InboxNav address={address} views={views} onCollapse={() => setFolded(true)} />
        </aside>
      )}
      <section
        aria-label={t`Conversations`}
        className="@container mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4 p-4 pb-28 md:p-6 lg:pb-8"
      >
        <AwayNotices address={address} />
        <Suspense fallback={null}>
          <List
            key={view}
            address={address}
            views={views}
            split={false}
            onRows={onRows}
            onSelecting={setSelecting}
            start={unfold}
          />
        </Suspense>
      </section>
      {views.dialogs}
    </div>
  )
}
