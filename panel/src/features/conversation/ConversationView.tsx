import { Trans, useLingui } from "@lingui/react/macro"
import { FileUpIcon } from "lucide-react"
import { Suspense, useEffect, useRef, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { usePhoneFrame } from "@/app/frame"
import { EmptyPage } from "@/components/EmptyPage"
import { LinkButton } from "@/components/LinkButton"
import { Skeleton } from "@/components/ui/skeleton"
import { useContact } from "@/features/contact/queries"
import { useConversationActions } from "@/features/conversation/actions"
import { AiBar } from "@/features/conversation/ai/AiBar"
import { useAiDrafts } from "@/features/conversation/ai/useAiDrafts"
import { Collision } from "@/features/conversation/Collision"
import { useComposer, type Composer } from "@/features/conversation/composer/handle"
import { ReplyBar } from "@/features/conversation/composer/ReplyBar"
import { CurrentContext, type Current } from "@/features/conversation/current"
import { Panel } from "@/features/conversation/details/Panel"
import { usePanel } from "@/features/conversation/details/usePanel"
import { FindBar } from "@/features/conversation/FindBar"
import { inboxHref } from "@/features/inbox/address"
import { conversationTitle, Header, PhoneFacts } from "@/features/conversation/header/Header"
import { TopBar, type ListPlace } from "@/features/conversation/header/TopBar"
import { mergedHere } from "@/features/conversation/merge/mergedHere"
import { useChatFallback } from "@/features/conversation/messages/fallback"
import { Timeline } from "@/features/conversation/messages/Timeline"
import { Notices } from "@/features/conversation/Notices"
import { isLink, isPick, type Open } from "@/features/conversation/open"
import { useConversation } from "@/features/conversation/queries"
import { canSplit } from "@/features/conversation/split"
import { useActions } from "@/features/conversation/useActions"
import { useChanges } from "@/features/conversation/useChanges"
import { useColleagues } from "@/features/conversation/useColleagues"
import { useFileDrop } from "@/features/conversation/useFileDrop"
import { useFind } from "@/features/conversation/useFind"
import { useMessageContext } from "@/features/conversation/useMessageContext"
import { useReadMark } from "@/features/conversation/useReadMark"
import { useThread, type ThreadData } from "@/features/conversation/useThread"
import { useQueryParams, useQueryString } from "@/hooks/use-query"
import { ApiError, isGone, type Channel, type Contact, type Conversation, type Message } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { lazy } from "@/lib/lazy"
import { writesMailbox } from "@/lib/mailbox"
import { usePageActions } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { useContactName } from "@/lib/source"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { useChannel, useChannelMap, useInboxes } from "@/lib/workspace"

const ForwardDialog = lazy(() =>
  import("@/features/conversation/ForwardDialog").then((m) => ({ default: m.ForwardDialog }))
)
const PickDialog = lazy(() => import("@/features/conversation/PickDialog").then((m) => ({ default: m.PickDialog })))
const MergeDialog = lazy(() =>
  import("@/features/conversation/merge/MergeDialog").then((m) => ({ default: m.MergeDialog }))
)
const PrintDialog = lazy(() =>
  import("@/features/conversation/print/PrintDialog").then((m) => ({ default: m.PrintDialog }))
)
const UnsubscribeDialog = lazy(() =>
  import("@/features/conversation/UnsubscribeDialog").then((m) => ({ default: m.UnsubscribeDialog }))
)
const SplitDialog = lazy(() => import("@/features/conversation/SplitDialog").then((m) => ({ default: m.SplitDialog })))
const PersonTagsDialog = lazy(() =>
  import("@/features/contact/TagsDialog").then((m) => ({ default: m.PersonTagsDialog }))
)
const TranscriptDialog = lazy(() =>
  import("@/features/conversation/TranscriptDialog").then((m) => ({ default: m.TranscriptDialog }))
)
const QuestionDialog = lazy(() =>
  import("@/features/settings/ai/QuestionDialog").then((m) => ({ default: m.QuestionDialog }))
)
const LinkDialog = lazy(() => import("@/features/linking/LinkDialog").then((m) => ({ default: m.LinkDialog })))

type Props = {
  id: string
  active: boolean
  back?: string
  place?: string
  list?: ListPlace
  onNext: () => void
  onReturn: () => void
  onLeave: () => void
}

function useOpenRequests(thread: ThreadData, { call }: Composer) {
  const params = useQueryParams()
  const note = params.get("compose") === "note"
  const draftId = params.get("draft")
  const edited = useRef(false)
  const target = draftId ? thread.items.find((m) => m.id === draftId) : undefined
  useEffect(() => {
    if (note) call((h) => h.focus("note"))
  }, [note, call])
  useEffect(() => {
    if (!target || edited.current) return
    edited.current = true
    call((h) => h.edit(target))
  }, [target, call])
}

function unanswered(c: Conversation, shown: Message[]) {
  if (c.status !== "open") return undefined
  const said = shown.filter((m) => m.kind === "message" && !m.draft)
  const answered = said.findLastIndex((m) => m.direction === "out")
  return said.slice(answered + 1).find((m) => m.direction === "in")?.created_at
}

function Loaded({
  c,
  contact,
  channel,
  active,
  back,
  place,
  list,
  onNext,
  onReturn,
  onLeave,
}: Props & { c: Conversation; contact?: Contact; channel?: Channel }) {
  const { t } = useLingui()
  const contactName = useContactName()
  const me = useSession().membership.member_id
  const inbox = useInboxes().data?.find((i) => i.id === c.inbox_id)
  const name = contact ? contactName(c, channel, contact.name, contact.emails[0]) : "…"
  const actions = useConversationActions(c, name, onNext, onReturn)
  const changes = useChanges(c, onNext)
  const trashed = !!c.trashed_at
  const editable = !trashed && writesMailbox(inbox)
  const letters = c.inbox_purpose === "mail" || (c.channel_kind === "email" && c.kind !== "feedback")
  const thread = useThread(c, contact, channel)
  const { shown, suggestion } = thread
  const ai = useAiDrafts({ c, inbox, editable, shown, suggestion })
  const current: Current = { c, contact, channel, inbox, name, letters, trashed, editable, actions, changes, ai }
  const { messages } = thread
  const composer = useComposer()
  const find = useFind(thread.shown)
  const colleagues = useColleagues(c, thread.items, !!thread.messages.data, actions, () =>
    composer.call((h) => h.focus("message"))
  )
  const settleRead = useReadMark(c.id, thread.shown.at(-1)?.id, trashed)
  const fallback = useChatFallback(c, contact, actions.chat, thread.inbound)
  const [panel, box] = usePanel(letters)
  const [open, setOpen] = useState<Open>(null)
  const [timing, setTiming] = useState<string | null>(null)
  const [expandQuoted, setExpandQuoted] = useState(false)
  const [allOpen, setAllOpen] = useState(false)
  const { ctx, edit, cancelSchedule } = useMessageContext({
    current,
    thread,
    composer,
    find,
    expandQuoted,
    onForward: (messageId) => setOpen({ forward: messageId }),
    onSplit: editable && canSplit(c, inbox, me) ? (messageId) => setOpen({ split: messageId }) : undefined,
    onUnsubscribe: (messageId) => setOpen({ unsubscribe: messageId }),
  })
  const groups = useActions({
    current,
    thread,
    composer,
    find,
    colleagues,
    onOpen: setOpen,
    onDetails: panel.toggle,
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
  })
  usePageActions({ title: t`This conversation`, actions: groups.flat() }, active)
  const drop = useFileDrop(editable, (files) => composer.call((h) => h.addFiles(files)))
  useOpenRequests(thread, composer)
  const title = conversationTitle(c, name, messages.hasNextPage ? undefined : thread.inbound[0]?.body)
  const waiting = unanswered(c, thread.shown)
  const leaving =
    open && typeof open === "object" && "unsubscribe" in open
      ? thread.items.find((m) => m.id === open.unsubscribe)
      : undefined
  const splitting =
    open && typeof open === "object" && "split" in open ? thread.items.find((m) => m.id === open.split) : undefined
  const count = messages.hasNextPage ? undefined : thread.shown.filter((m) => m.kind === "message" && !m.draft).length
  return (
    <CurrentContext value={current}>
      <TopBar
        title={title}
        back={back}
        place={place}
        list={list}
        open={open}
        onOpen={setOpen}
        groups={groups}
        keys={active}
      />
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 lg:px-6" data-conversation-id={c.id}>
        <Header title={title} waiting={waiting} count={count} />
        <PhoneFacts waiting={waiting} count={count} />
        <div
          ref={box}
          className={cn(
            "grid items-start gap-8",
            panel.inline && panel.open && "grid-cols-[minmax(0,1fr)_16rem] 2xl:grid-cols-[minmax(0,1fr)_18rem]"
          )}
        >
          <section aria-label={name} className="relative flex min-w-0 flex-col" {...drop.props}>
            <Notices />
            {find.open && <FindBar find={find} />}
            <Timeline
              thread={thread}
              ctx={ctx}
              allOpen={allOpen}
              onAllOpen={() => setAllOpen(true)}
              contactTyping={colleagues.contactTyping}
              fallback={fallback}
              timing={timing}
              onTiming={setTiming}
              onEdit={edit}
              onCancel={cancelSchedule}
            />
            {editable && (
              <footer className="mt-6 flex flex-col gap-2 border-t pt-6 max-sm:sticky max-sm:bottom-(--tab-inset) max-sm:z-10 max-sm:-mx-4 max-sm:mt-4 max-sm:max-h-[65svh] max-sm:overflow-y-auto max-sm:bg-background max-sm:px-4 max-sm:pt-3 max-sm:pb-[max(0px,calc(env(safe-area-inset-bottom)-var(--tab-inset)))]">
                <AiBar items={thread.items} />
                <Collision colleagues={colleagues} />
                <ReplyBar composer={composer} thread={thread} ctx={ctx} fallback={fallback} />
              </footer>
            )}
            {drop.dragging && (
              <div className="pointer-events-none absolute inset-0 flex bg-background/90">
                <EmptyPage icon={<FileUpIcon />} title={<Trans>Drop files to attach them to your reply</Trans>} />
              </div>
            )}
          </section>
          <Panel panel={panel} messages={thread.shown} onOpen={setOpen} />
        </div>
      </div>
      {changes.dialog}
      <Suspense fallback={null}>
        {isPick(open) && <PickDialog pick={open} onClose={() => setOpen(null)} />}
        {open === "merge" && <MergeDialog chosen={[c]} onClose={() => setOpen(null)} />}
        {isLink(open) && <LinkDialog kind={open} c={c} messages={thread.shown} onClose={() => setOpen(null)} />}
        {open === "print" && <PrintDialog title={title} thread={thread} ctx={ctx} onClose={() => setOpen(null)} />}
        {open === "tags" && <PersonTagsDialog contactId={c.contact_id} onClose={() => setOpen(null)} />}
        {open === "transcript" && <TranscriptDialog c={c} onClose={() => setOpen(null)} />}
        {ai.saving && (
          <QuestionDialog
            inboxId={c.inbox_id}
            origin={{ conversationId: c.id, run: { id: ai.saving.id, messageId: ai.saving.message_id } }}
            locale={ai.saving.language}
            onClose={() => ai.setSaving(null)}
          />
        )}
        {splitting && <SplitDialog c={c} m={splitting} onClose={() => setOpen(null)} />}
        {leaving && <UnsubscribeDialog m={leaving} ctx={ctx} onClose={() => setOpen(null)} />}
        {open && typeof open === "object" && "forward" in open && (
          <ForwardDialog c={c} messageId={open.forward} messages={thread.shown} onClose={() => setOpen(null)} />
        )}
      </Suspense>
    </CurrentContext>
  )
}

function mergedInto(error: unknown) {
  return error instanceof ApiError ? (error.body as { merged_into_id?: string } | undefined)?.merged_into_id : undefined
}

function Merged({ from, to }: { from: string; to: string }) {
  const { t } = useLingui()
  const { replace } = useRouter()
  const search = useQueryString()
  useEffect(() => {
    if (!mergedHere.delete(from))
      toast(t`This conversation was merged into another one. You are looking at that one now.`)
    replace(inboxHref(search, {}, to), { block: false })
  }, [from, to, search, replace, t])
  return null
}

export function ConversationView(props: Props) {
  usePhoneFrame({ tabBar: false })
  const errorText = useErrorText()
  const conversation = useConversation(props.id)
  const c = conversation.data
  const contact = useContact(c?.contact_id)
  const channels = useChannelMap()
  const known = c?.channel_id ? channels.get(c.channel_id) : undefined
  const fetched = useChannel(c?.channel_id && !known ? c.channel_id : undefined).data
  if (conversation.isPending)
    return (
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-6 h-24 w-2/3" />
      </div>
    )
  const merged = mergedInto(conversation.error)
  if (merged) return <Merged from={props.id} to={merged} />
  if (!c || isGone(conversation.error))
    return (
      <EmptyPage
        title={<Trans>This conversation is not available</Trans>}
        text={errorText(conversation.error ?? new ApiError(404))}
        action={
          <LinkButton variant="outline" to={props.back ?? "/inbox"}>
            <Trans>Back to the list</Trans>
          </LinkButton>
        }
      />
    )
  return <Loaded {...props} c={c} contact={contact.data} channel={known ?? fetched} />
}
