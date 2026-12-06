import { Trans } from "@lingui/react/macro"
import { lazy, Suspense, useEffect, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router"

import { EmptyView } from "@/components/common/EmptyView"
import { useContactName } from "@/components/common/Source"
import { useErrorText } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useContact } from "@/features/contact/queries"
import { useConversationActions } from "@/features/conversation/actions"
import { Collision } from "@/features/conversation/Collision"
import { column } from "@/features/conversation/column"
import { useComposer } from "@/features/conversation/composer/handle"
import { ReplyBar } from "@/features/conversation/composer/ReplyBar"
import { CurrentContext, type Current } from "@/features/conversation/current"
import { DetailsPane } from "@/features/conversation/details/DetailsPane"
import { Dialogs } from "@/features/conversation/Dialogs"
import { Header } from "@/features/conversation/header/Header"
import { isMore, type Dialog, type OpenMenu } from "@/features/conversation/header/menus"
import { MoreMenu } from "@/features/conversation/header/MoreMenu"
import { FallbackLine, useChatFallback } from "@/features/conversation/messages/fallback"
import { Timeline } from "@/features/conversation/messages/Timeline"
import { Notices } from "@/features/conversation/Notices"
import { useConversation, useDraftActions } from "@/features/conversation/queries"
import { useChanges } from "@/features/conversation/useChanges"
import { useColleagues } from "@/features/conversation/useColleagues"
import { useCommands, useFilterLike } from "@/features/conversation/useCommands"
import { useFileDrop } from "@/features/conversation/useFileDrop"
import { useFind } from "@/features/conversation/useFind"
import { useMessageContext } from "@/features/conversation/useMessageContext"
import { useReadMark } from "@/features/conversation/useReadMark"
import { useThread } from "@/features/conversation/useThread"
import { ApiError, isGone, type Channel, type Contact, type Conversation, type Message } from "@/lib/api"
import { writesMailbox } from "@/lib/mailbox"
import { cn } from "@/lib/utils"
import { useChannel, useChannelMap, useInboxes } from "@/lib/workspace"

const FindBar = lazy(() => import("@/features/conversation/FindBar").then((m) => ({ default: m.FindBar })))

type Props = {
  id: string
  keys: boolean
  openDraft?: string
  panel: boolean
  inlinePanel: boolean
  onPanel: (open: boolean) => void
  onNext: () => void
  onLeave: () => void
}

export function ConversationView(props: Props) {
  const errorText = useErrorText()
  const conversation = useConversation(props.id)
  const c = conversation.data
  const contact = useContact(c?.contact_id)
  const channels = useChannelMap()
  const known = c?.channel_id ? channels.get(c.channel_id) : undefined
  const fetched = useChannel(c?.channel_id && !known ? c.channel_id : undefined).data
  if (conversation.isPending)
    return (
      <div className={cn(column, "flex flex-col gap-3 pt-4")} data-testid="conversation-loading">
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-6 h-24 w-full" />
      </div>
    )
  if (!c || isGone(conversation.error))
    return (
      <EmptyView
        className="flex-1"
        title={<Trans>This conversation is not available</Trans>}
        text={errorText(conversation.error ?? new ApiError(404))}
        action={
          <Button variant="outline" size="bar" render={<Link to="/inbox" />}>
            <Trans>Back to the list</Trans>
          </Button>
        }
      />
    )
  return <Loaded {...props} c={c} contact={contact.data} channel={known ?? fetched} />
}

function focusSoon(selector: string, tries = 90) {
  const el = document.querySelector<HTMLElement>(selector)
  if (el) el.focus()
  else if (tries > 0) requestAnimationFrame(() => focusSoon(selector, tries - 1))
}

function useOpenRequests(
  openDraft: string | undefined,
  thread: ReturnType<typeof useThread>,
  composer: ReturnType<typeof useComposer>
) {
  const { call } = composer
  const note = useSearchParams()[0].get("compose") === "note"
  const edited = useRef(false)
  const target = openDraft ? thread.items.find((m) => m.id === openDraft) : undefined
  useEffect(() => {
    if (note) call((h) => h.focus("note"))
  }, [note, call])
  useEffect(() => {
    if (!target || edited.current) return
    edited.current = true
    call((h) => h.edit(target))
  }, [target, call])
}

function unanswered(c: Conversation, last?: Message) {
  return last && c.last_message_at && last.created_at >= c.last_message_at ? last.created_at : undefined
}

function Loaded({
  c,
  contact,
  channel,
  keys,
  openDraft,
  panel,
  inlinePanel,
  onPanel,
  onNext,
  onLeave,
}: Props & { c: Conversation; contact?: Contact; channel?: Channel }) {
  const contactName = useContactName()
  const inbox = useInboxes().data?.find((i) => i.id === c.inbox_id)
  const name = contact ? contactName(c, channel, contact.name, contact.emails[0]) : "…"
  const actions = useConversationActions(c, name, onNext)
  const changes = useChanges(c, onNext)
  const trashed = !!c.trashed_at
  const current: Current = {
    c,
    contact,
    channel,
    inbox,
    name,
    letters: c.inbox_purpose === "mail" || (c.channel_kind === "email" && c.kind !== "feedback"),
    trashed,
    editable: !trashed && writesMailbox(inbox),
    actions,
    changes,
  }
  const { editable } = current
  const thread = useThread(c, contact, channel)
  const composer = useComposer()
  const find = useFind(thread.shown)
  const colleagues = useColleagues(c, thread.items, !!thread.messages.data, actions, () =>
    composer.call((h) => h.focus("message"))
  )
  const settleRead = useReadMark(c.id, thread.shown.at(-1)?.id, trashed)
  const fallback = useChatFallback(c, contact, actions.chat, thread.inbound)
  const drafts = useDraftActions()
  const onFilter = useFilterLike(c.inbox_id)
  const [menu, setMenu] = useState<OpenMenu>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [timing, setTiming] = useState<string | null>(null)
  const [expandQuoted, setExpandQuoted] = useState(false)
  const [allOpen, setAllOpen] = useState(false)
  const { ctx, edit, cancelSchedule } = useMessageContext({
    current,
    thread,
    composer,
    find,
    expandQuoted,
    onDialog: setDialog,
    onFilter,
  })
  const commands = useCommands({
    current,
    thread,
    composer,
    find,
    colleagues,
    enabled: keys,
    onMenu: setMenu,
    onDialog: setDialog,
    onDetails: () => onPanel(!panel),
    onReveal: (part) => {
      onPanel(true)
      focusSoon(
        part === "fields"
          ? "[data-testid=conversation-fields] [data-field-input]"
          : "[data-testid=panel-earlier] [data-testid=contact-conversation]"
      )
    },
    onUnread: () => {
      settleRead()
      changes.unread()
      onLeave()
    },
    onQuoted: () => setExpandQuoted((x) => !x),
    onExpand: () => setAllOpen((x) => !x),
    onEdit: edit,
    onCancelSchedule: cancelSchedule,
    onTiming: setTiming,
    onFilter,
  })
  const drop = useFileDrop(editable, (files) =>
    composer.call((h) => {
      h.addFiles(files)
      h.focus()
    })
  )
  useOpenRequests(openDraft, thread, composer)
  return (
    <CurrentContext value={current}>
      <div className="flex min-h-0 min-w-0 flex-1">
        <section
          aria-label={name}
          className="relative flex min-h-0 min-w-0 flex-1 flex-col"
          data-testid="conversation"
          data-conversation-id={c.id}
          {...drop.props}
        >
          <Header
            waiting={unanswered(c, thread.inbound.at(-1))}
            menu={menu}
            onMenu={setMenu}
            onDetails={() => onPanel(!panel)}
            more={<MoreMenu view={isMore(menu) ? menu : null} onView={setMenu} run={commands} />}
          />
          <Notices />
          <Suspense fallback={null}>{find.open && <FindBar find={find} />}</Suspense>
          <div className="min-h-0 flex-1">
            <Timeline
              thread={thread}
              ctx={ctx}
              allOpen={allOpen}
              onAllOpen={() => setAllOpen(true)}
              contactTyping={colleagues.contactTyping}
              timing={timing}
              onTiming={setTiming}
              onEdit={edit}
              onCancel={cancelSchedule}
              tail={fallback && <FallbackLine name={name} fallback={fallback} />}
            />
          </div>
          {editable && (
            <footer className="shrink-0 pe-gutter phone:pb-safe">
              <div className={cn(column, "pt-1 pb-4 phone:pb-2")}>
                <Collision colleagues={colleagues} />
                <ReplyBar
                  composer={composer}
                  thread={thread}
                  ctx={ctx}
                  fallback={fallback}
                  onDiscard={(m) => drafts.discard.mutate(m)}
                />
              </div>
            </footer>
          )}
          {drop.dragging && (
            <div
              className="pointer-events-none absolute inset-2 z-30 grid place-items-center rounded-xl border-2 border-dashed border-input bg-background/90 text-reading font-medium"
              data-testid="drop-overlay"
            >
              <Trans>Drop files to attach them to your reply</Trans>
            </div>
          )}
        </section>
        <DetailsPane
          inline={inlinePanel}
          open={panel}
          onClose={() => onPanel(false)}
          messages={thread.shown}
          onDialog={setDialog}
        />
      </div>
      {changes.dialog}
      <Dialogs dialog={dialog} messages={thread.shown} onClose={() => setDialog(null)} />
    </CurrentContext>
  )
}
