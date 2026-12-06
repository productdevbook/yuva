import { useLingui } from "@lingui/react/macro"
import { SquarePenIcon } from "lucide-react"
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router"

import { autoOpen, useAutoOpened } from "@/components/common/autoOpen"
import { MenuButton } from "@/components/common/MenuButton"
import { OverflowTabs } from "@/components/common/OverflowTabs"
import { SHORTCUTS } from "@/components/common/shortcuts"
import { PhoneBackBar } from "@/components/shell/PhoneBackBar"
import { Button } from "@/components/ui/button"
import { STATUS_VIEWS, useInboxAddress, type InboxAddress, type InboxView } from "@/features/inbox/address"
import { AwayBanner } from "@/features/inbox/AwayBanner"
import { ConversationList } from "@/features/inbox/ConversationList"
import { InboxFilter, InboxFilterChips } from "@/features/inbox/InboxFilter"
import { InboxMenu, useViewNames } from "@/features/inbox/InboxMenu"
import { InboxSearch } from "@/features/inbox/InboxSearch"
import { useCounts, useDrafts } from "@/features/inbox/queries"
import { ImportBanner } from "@/features/migrations/ImportBanner"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useLatest } from "@/hooks/use-latest"
import { useMediaQuery } from "@/hooks/use-media-query"
import { useViewing } from "@/lib/realtime"
import { useChannelMap } from "@/lib/workspace"

const loadNew = () => import("@/features/inbox/NewItems")
const NewItems = lazy(loadNew)
const DraftList = lazy(() => import("@/features/inbox/DraftList").then((m) => ({ default: m.DraftList })))
const MentionList = lazy(() => import("@/features/inbox/MentionList").then((m) => ({ default: m.MentionList })))
const StartConversation = lazy(() => import("@/features/inbox/StartConversation"))
const ConversationView = lazy(() =>
  import("@/features/conversation/ConversationView").then((m) => ({ default: m.ConversationView }))
)
const Compose = lazy(() => import("@/features/mail/Compose").then((m) => ({ default: m.Compose })))

const PANEL_KEY = "inbox-details"

function useDetails() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(PANEL_KEY) === "open"
    } catch {
      return false
    }
  })
  const set = useCallback((next: boolean) => {
    setOpen(next)
    try {
      localStorage.setItem(PANEL_KEY, next ? "open" : "closed")
    } catch {
      return
    }
  }, [])
  return [open, set] as const
}

function NewButton({ onStart, onMail }: { onStart: () => void; onMail?: () => void }) {
  const { t } = useLingui()
  if (!onMail)
    return (
      <Button
        variant="ghost"
        size="icon-bar"
        onClick={onStart}
        aria-label={t`New conversation`}
        title={t`New conversation`}
        data-testid="new-conversation"
      >
        <SquarePenIcon aria-hidden />
      </Button>
    )
  return (
    <MenuButton
      load={loadNew}
      menu={<NewItems onStart={onStart} onMail={onMail} />}
      variant="ghost"
      size="icon-bar"
      className="text-foreground"
      aria-label={t`New conversation`}
      title={t`New conversation`}
      data-testid="new"
    >
      <SquarePenIcon aria-hidden />
    </MenuButton>
  )
}

function ListHead({ address }: { address: InboxAddress }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const names = useViewNames()
  const counts = useCounts(undefined, null, address.product).data
  const canMail = [...useChannelMap().values()].some((c) => c.kind === "email")
  const starting = address.params.get("new") === "conversation"
  const { view, saved, scope, href } = address
  const count: Partial<Record<InboxView, number>> = {
    todo: counts?.all,
    waiting: counts?.pending,
    snoozed: counts?.snoozed,
  }
  const status = STATUS_VIEWS.some((v) => v === view) && !saved
  const place = scope?.inbox.name ?? t`Inbox`
  const start = (what: string) => navigate(`${href()}${href().includes("?") ? "&" : "?"}new=${what}`)
  const compose = canMail ? () => start("mail") : undefined
  useHotkeys({ [SHORTCUTS.newMail]: () => compose?.() })
  return (
    <header className="flex shrink-0 flex-col gap-2 border-b border-hairline pt-3" data-testid="inbox-head">
      <div className="flex items-center gap-1 ps-4 pe-2.5">
        <h1 className="m-0 min-w-0 flex-1 truncate text-heading font-semibold">
          {saved ? (saved.view?.name ?? "") : status || view === "all" ? place : names[view]}
        </h1>
        <InboxFilter address={address} />
        <InboxMenu address={address} />
        <NewButton onStart={() => start("conversation")} onMail={compose} />
      </div>
      <div className="px-4">
        <InboxSearch address={address} />
      </div>
      <OverflowTabs
        items={STATUS_VIEWS.map((v) => ({
          key: v,
          label: names[v],
          to: href({ view: v, q: undefined }),
          count: count[v] || undefined,
          testId: `view-${v}`,
        }))}
        current={status ? view : null}
        label={t`Views`}
        className="mx-0 px-4"
      />
      {starting && (
        <Suspense fallback={null}>
          <StartConversation open onOpenChange={(open) => !open && navigate(href(), { replace: true })} />
        </Suspense>
      )}
    </header>
  )
}

function ComposePane({ address, onClose }: { address: InboxAddress; onClose: () => void }) {
  const { t } = useLingui()
  const draftId = address.params.get("draft")
  const drafts = useDrafts({ mine: true, scheduled: false }, !!draftId)
  const draft = drafts.data?.pages.flatMap((p) => p.items).find((x) => x.draft.id === draftId)
  if (draftId && !draft && drafts.isPending) return null
  return (
    <Suspense fallback={null}>
      <Compose
        key={draftId ?? "new"}
        boxes={address.scope?.inboxes.map((i) => i.id)}
        draft={draft}
        onClose={onClose}
        backLabel={t`Inbox`}
      />
    </Suspense>
  )
}

export function InboxPage() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const address = useInboxAddress()
  const { id, view, href, params } = address
  const split = useMediaQuery("(min-width: 1100px)")
  const wide = useMediaQuery("(min-width: 1320px)")
  const [stored, setStored] = useDetails()
  const [sheet, setSheet] = useState<string | null>(null)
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
  const onRows = useCallback(
    (ids: string[]) => {
      rows.current = ids
      const at = ids.indexOf(idRef.current ?? "")
      if (at >= 0) spot.current = at
    },
    [idRef]
  )
  useEffect(() => {
    const at = rows.current.indexOf(id ?? "")
    if (at >= 0) spot.current = at
  }, [id])
  const autoOpened = useAutoOpened()
  useViewing(autoOpened ? undefined : (id ?? undefined))
  const composing = params.get("new") === "mail"
  const opened = !!id || composing
  const toList = () => navigate(href())
  const next = () => {
    if (!here.current || idRef.current !== id) return
    const at = rows.current.indexOf(id ?? "")
    const to =
      at < 0
        ? (rows.current[spot.current] ?? rows.current[spot.current - 1])
        : (rows.current[at + 1] ?? rows.current[at - 1])
    navigate(href({}, split && to !== id ? to : null), { state: autoOpen.state })
  }
  useHotkeys({ Escape: toList }, opened && !selecting && !split)
  const List =
    view === "mentions" ? MentionList : view === "drafts" || view === "suggested" ? DraftList : ConversationList
  return (
    <div className="flex min-h-0 min-w-0 flex-1 bg-background" data-testid="inbox-page">
      {(split || !opened) && (
        <section
          aria-label={t`Conversations`}
          className="flex min-h-0 w-full min-w-0 flex-col designer:w-inbox-list designer:shrink-0 designer:border-e designer:border-hairline"
          data-testid="list-pane"
        >
          <ListHead address={address} />
          <InboxFilterChips address={address} />
          <div className="flex flex-col gap-2 px-4 pt-2 empty:hidden">
            <AwayBanner />
            <ImportBanner />
          </div>
          <Suspense fallback={null}>
            <List key={view} address={address} split={split && !composing} onRows={onRows} onSelecting={setSelecting} />
          </Suspense>
        </section>
      )}
      {(split || opened) && (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="detail-pane">
          {!split && !composing && <PhoneBackBar label={t`Inbox`} to={href()} />}
          {composing ? (
            <ComposePane address={address} onClose={toList} />
          ) : id ? (
            <Suspense fallback={null}>
              <ConversationView
                key={id}
                id={id}
                keys={!selecting}
                openDraft={params.get("draft") ?? undefined}
                panel={wide ? stored : sheet === id}
                inlinePanel={wide}
                onPanel={wide ? setStored : (open) => setSheet(open ? id : null)}
                onNext={next}
                onLeave={toList}
              />
            </Suspense>
          ) : (
            <div className="flex-1" />
          )}
        </div>
      )}
    </div>
  )
}
