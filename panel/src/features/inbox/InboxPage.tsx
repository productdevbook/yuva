import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Suspense, useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { useIsPhone } from "@/app/frame"
import { EmptyPage } from "@/components/EmptyPage"
import { useInboxAddress, type InboxAddress } from "@/features/inbox/address"
import { AwayNotices } from "@/features/inbox/AwayNotices"
import { ConversationList } from "@/features/inbox/ConversationList"
import { useListName } from "@/features/inbox/viewNames"
import { useViewActions } from "@/features/inbox/views/useViewActions"
import { useHome } from "@/features/overview/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useLatest } from "@/hooks/use-latest"
import { autoOpen, useAutoOpened } from "@/lib/autoOpen"
import { lazy } from "@/lib/lazy"
import { useViewing } from "@/lib/realtime"
import { cn } from "@/lib/utils"

const DraftList = lazy(() => import("@/features/inbox/DraftList").then((m) => ({ default: m.DraftList })))
const SuggestedDrafts = lazy(() =>
  import("@/features/inbox/drafts/SuggestedDrafts").then((m) => ({ default: m.SuggestedDrafts }))
)
const MentionList = lazy(() => import("@/features/inbox/MentionList").then((m) => ({ default: m.MentionList })))
const NewMail = lazy(() => import("@/features/compose/NewMail").then((m) => ({ default: m.NewMail })))
const ConversationView = lazy(() =>
  import("@/features/conversation/ConversationView").then((m) => ({ default: m.ConversationView }))
)

function Idle({ address, rows }: { address: InboxAddress; rows: number }) {
  const closed = useHome(address.product).data?.activity.days.at(-1)?.closed ?? 0
  const queue = address.view === "todo" && !address.saved && !address.q && !address.narrowed
  if (rows > 0) return <EmptyPage title={<Trans>Pick a conversation from the list.</Trans>} />
  if (!queue) return null
  return (
    <EmptyPage
      title={<Trans>Nobody is waiting for a reply</Trans>}
      text={
        closed > 0 && (
          <Plural
            value={closed}
            one="Today the team closed # conversation."
            other="Today the team closed # conversations."
          />
        )
      }
    />
  )
}

export function InboxPage() {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const address = useInboxAddress()
  const { id, view, href, params } = address
  const views = useViewActions(address)
  const phone = useIsPhone()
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
  return (
    <div className="y-mn y-full flex min-h-0 flex-1 flex-col" data-page="Inbox">
      <div className={cn("y-ibx min-h-0 flex-1 sm:h-auto sm:grid-rows-[minmax(0,1fr)]", opened && "y-reading")}>
        <section aria-label={t`Conversations`} className="y-ibl @container max-sm:pb-28">
          <div className="flex flex-col gap-2 px-4 pt-3 empty:hidden">
            <AwayNotices address={address} />
          </div>
          <Suspense fallback={null}>
            <List key={view} address={address} views={views} split={false} onRows={onRows} onSelecting={setSelecting} />
          </Suspense>
        </section>
        {(opened || !phone) && (
          <Suspense fallback={<section className="y-ibc" />}>
            {composing ? (
              <section aria-label={t`New e-mail`} className="y-ibc">
                <NewMail key={params.get("draft") ?? "new"} address={address} onClose={toList} />
              </section>
            ) : id ? (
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
            ) : (
              <section className="y-ibc">
                <div className="y-ibempty">
                  <Idle address={address} rows={ids.length} />
                </div>
              </section>
            )}
          </Suspense>
        )}
      </div>
      {views.dialogs}
    </div>
  )
}
