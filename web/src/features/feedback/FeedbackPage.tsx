import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, CopyIcon } from "lucide-react"
import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"

import {
  ContactAvatar,
  Dot,
  ErrorLine,
  isVisitor,
  Segmented,
  toast,
  TopPortal,
  TopSlotProvider,
  useCopy,
  VisitorAvatar,
} from "@/components/common"
import { DetailLayout, DetailTitle } from "@/components/common/DetailLayout"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { PropertiesPanel, PropertyGroup, PropertyRow } from "@/components/common/PropertiesPanel"
import { useFeedbackCategories } from "@/components/common/feedbackCategories"
import { SHORTCUTS } from "@/components/common/ShortcutSheet"
import { SettingsGroup } from "@/components/common/SettingsGroup"
import { PageHeader } from "@/components/shell/PageHeader"
import { formatDateTime, useEnumText, useErrorText } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { useContact } from "@/features/contact/queries"
import { contactName } from "@/features/contact/Section"
import { useConversationActions } from "@/features/conversation/actions"
import { ChatView } from "@/features/conversation/ChatView"
import { useFeedbackRows } from "@/features/conversation/Feedback"
import { isPreviewable } from "@/features/conversation/messages/Attachments"
import { useConversation, useMessages, useUpdateConversation } from "@/features/conversation/queries"
import { feedbackBack } from "@/features/feedback/FeedbackHome"
import { CategoryPill, feedbackPlace } from "@/features/feedback/FeedbackList"
import { Lightbox } from "@/features/feedback/Lightbox"
import { IssuesCard } from "@/features/feedback/IssuesCard"
import { RoadmapCard } from "@/features/feedback/RoadmapCard"
import { feedbackDraft } from "@/features/issues/draft"
import { IssueDialogs, type IssueMode } from "@/features/issues/IssueMenu"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { attachmentUrl, type Conversation, type Feedback, type FeedbackProgress } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useInboxes } from "@/lib/workspace"

const LinkIdeaDialog = lazy(() => import("@/features/roadmap/LinkIdeaDialog"))

const STEPS = ["none", "planned", "in_progress", "done", "wont_do"] as const

function ProgressPicker({ c }: { c: Conversation }) {
  const { t } = useLingui()
  const text = useEnumText()
  const errorText = useErrorText()
  const updater = useUpdateConversation(c.id)
  const current = c.feedback?.progress ?? "none"
  const set = (v: (typeof STEPS)[number]) =>
    updater.mutate(
      { feedback_progress: v === "none" ? null : (v as FeedbackProgress) },
      { onError: (e) => toast(errorText(e)) }
    )
  return (
    <div className="overflow-x-auto" data-testid="progress-strip">
      <Segmented
        value={current}
        onChange={set}
        label={t`Progress`}
        items={STEPS.map((p) => ({
          value: p,
          label: p === "none" ? t`None` : text.progress[p],
          testId: `progress-step-${p}`,
        }))}
      />
    </div>
  )
}

function Shots({ c }: { c: Conversation }) {
  const { workspaceId } = useSession()
  const messages = useMessages(c.id)
  const [open, setOpen] = useState<number | null>(null)
  const first = (messages.data?.pages ?? [])
    .flatMap((p) => p.items)
    .filter((m) => m.kind === "message" && m.direction !== "out")
    .at(-1)
  const items = (first?.attachments ?? []).filter(isPreviewable)
  if (items.length === 0) return null
  const shots = items.map((a) => ({ id: a.id, url: attachmentUrl(a, workspaceId), name: a.filename }))
  return (
    <div className="flex flex-wrap gap-2" data-testid="attachments">
      {shots.map((a, i) => (
        <button
          key={a.id}
          type="button"
          onClick={() => setOpen(i)}
          className="block h-32 w-18 overflow-hidden rounded-lg border border-hairline bg-raise outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title={a.name}
          data-testid="attachment"
        >
          <img src={a.url} alt={a.name} loading="lazy" className="size-full object-cover" />
        </button>
      ))}
      {open !== null && <Lightbox shots={shots} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </div>
  )
}

function useCopyDetails(c: Conversation, f: Feedback) {
  const { t } = useLingui()
  const { find } = useFeedbackCategories()
  const rows = useFeedbackRows(f)
  const [copied, copy] = useCopy()
  const copyAll = () =>
    copy([`${t`Category`}: ${find(f.category, c.inbox_id).name}`, ...rows.map(([k, v]) => `${k}: ${v}`)].join("\n"))
  useHotkeys({ [SHORTCUTS.copyDetails]: () => void copyAll() })
  return { rows, copied, copyAll }
}

function DeviceGroup({ c, f }: { c: Conversation; f: Feedback }) {
  const { t } = useLingui()
  const { rows, copied, copyAll } = useCopyDetails(c, f)
  if (rows.length === 0) return null
  return (
    <PropertyGroup
      testId="feedback-details"
      title={t`Device and app`}
      action={
        <Button
          type="button"
          variant="plain"
          size="icon-xs"
          onClick={() => void copyAll()}
          aria-label={t`Copy the feedback details`}
          title={t`Copy the feedback details (Y)`}
          data-testid="copy-feedback"
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
        </Button>
      }
    >
      {rows.map(([k, v, mono]) => (
        <PropertyRow key={k} label={k} title={v} value={<span className={cn(mono && "font-mono")}>{v}</span>} />
      ))}
    </PropertyGroup>
  )
}

function Actions({
  c,
  name,
  onReply,
  onIdea,
  onIssue,
  progress,
}: {
  c: Conversation
  name: string
  onReply: () => void
  onIdea: () => void
  onIssue: (mode: IssueMode) => void
  progress: React.RefObject<HTMLElement | null>
}) {
  const { t } = useLingui()
  const actions = useConversationActions(c, name)
  const errorText = useErrorText()
  const updater = useUpdateConversation(c.id)
  const closed = c.status === "closed"
  const resolve = () =>
    updater.mutate(
      { status: "closed" },
      {
        onSuccess: () => toast(t`Resolved. It moved to the Resolved tab.`, () => updater.mutate({ status: "open" })),
        onError: (e) => toast(errorText(e)),
      }
    )
  const toggle = closed ? actions.reopen : resolve
  useHotkeys({
    [SHORTCUTS.reply]: onReply,
    [SHORTCUTS.close]: toggle,
    [SHORTCUTS.progress]: () => progress.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus(),
    [SHORTCUTS.idea]: onIdea,
    [SHORTCUTS.createIssue]: () => onIssue("create"),
    [SHORTCUTS.linkIssue]: () => onIssue("link"),
  })
  return (
    <TopPortal>
      <Button
        variant="plain"
        size="bar"
        onClick={toggle}
        title={closed ? undefined : t`Resolve (E)`}
        data-testid={closed ? "reopen-conversation" : "close-conversation"}
      >
        {closed ? <Trans>Reopen</Trans> : <Trans>Resolve</Trans>}
      </Button>
      <Button size="bar" onClick={onReply} title={t`Reply (R)`} data-testid="feedback-reply">
        <Trans>Reply</Trans>
      </Button>
    </TopPortal>
  )
}

function Detail({ c, onReply }: { c: Conversation; onReply: () => void }) {
  const { t, i18n } = useLingui()
  const contact = useContact(c.contact_id).data
  const inbox = useInboxes().data?.find((i) => i.id === c.inbox_id)
  const [ideaLinking, setIdeaLinking] = useState<"link" | "new" | null>(null)
  const [issueMode, setIssueMode] = useState<IssueMode | null>(null)
  const progress = useRef<HTMLDivElement>(null)
  const f = c.feedback
  const name = contact ? contactName(contact, t`Unnamed contact`) : c.contact_id ? "…" : ""
  const raw = (f?.text || c.subject).trim()
  const [title, ...rest] = raw.split("\n")
  const body = rest.join("\n").trim()
  const where = feedbackPlace(f)
  return (
    <article data-testid="feedback-detail" data-conversation-id={c.id}>
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-small text-muted-foreground">
        {f && <CategoryPill category={f.category} inboxId={c.inbox_id} />}
        {inbox && (
          <>
            <Dot color={inbox.branding.color} className="size-1.75 rounded-full" />
            <span className="truncate">{inbox.name}</span>
          </>
        )}
        {where && (
          <>
            <span aria-hidden>·</span>
            <span className="min-w-0 truncate">{where}</span>
          </>
        )}
      </div>
      <div className="mt-2" dir="auto">
        <DetailTitle value={title} className="text-balance" />
      </div>
      <p className="m-0 mt-1.5 text-small text-muted-foreground">
        {contact && (
          <>
            <Link
              to={`/contacts/${contact.id}`}
              className="rounded-sm text-fg2 underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {name}
            </Link>
            {" · "}
          </>
        )}
        <time dateTime={c.created_at}>{formatDateTime(c.created_at, i18n.locale)}</time>
      </p>
      {body && (
        <p className="m-0 mt-6 text-body leading-6 whitespace-pre-line text-fg2" dir="auto">
          {body}
        </p>
      )}
      <div className="mt-4 empty:hidden">
        <Shots c={c} />
      </div>
      <div className="mt-8 flex flex-col gap-8">
        <div ref={progress}>
          <SettingsGroup
            title={<Trans>Progress</Trans>}
            description={
              c.idea ? (
                <Trans>
                  Moving the idea to Planned, In progress or Shipped sets this for linked feedback that has no progress
                  yet.
                </Trans>
              ) : (
                <Trans>Progress · the person sees this</Trans>
              )
            }
          >
            <ProgressPicker c={c} />
          </SettingsGroup>
        </div>
        <RoadmapCard c={c} onLink={() => setIdeaLinking("link")} onNew={() => setIdeaLinking("new")} />
        <IssuesCard c={c} onCreate={() => setIssueMode("create")} onLink={() => setIssueMode("link")} />
      </div>
      <Actions
        c={c}
        name={name}
        onReply={onReply}
        onIdea={() => setIdeaLinking("link")}
        onIssue={setIssueMode}
        progress={progress}
      />
      <IssueDialogs
        subject={{ kind: "conversation", id: c.id }}
        mode={issueMode}
        draft={feedbackDraft(c)}
        onClose={() => setIssueMode(null)}
      />
      {ideaLinking && (
        <Suspense fallback={null}>
          <LinkIdeaDialog c={c} startNew={ideaLinking === "new"} onClose={() => setIdeaLinking(null)} />
        </Suspense>
      )}
    </article>
  )
}

function DetailInfo({ c }: { c: Conversation }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const contact = useContact(c.contact_id).data
  const inbox = useInboxes().data?.find((i) => i.id === c.inbox_id)
  const fmt = new Intl.NumberFormat(i18n.locale)
  const name = contact ? contactName(contact, t`Unnamed contact`) : ""
  const visitor = !!contact && isVisitor(contact.name, contact.emails[0])
  const progress = c.feedback?.progress
  return (
    <PropertiesPanel label={t`Details`} look="ruled" docked={false}>
      {contact && (
        <PropertyGroup title={t`From`}>
          <PropertyRow
            label={t`Person`}
            icon={
              visitor ? (
                <VisitorAvatar className="size-5" />
              ) : (
                <ContactAvatar id={contact.id} name={name} className="size-5 text-tiny font-medium" />
              )
            }
            value={name}
            to={`/contacts/${contact.id}`}
            testId="feedback-contact"
          />
          {contact.emails[0] && contact.emails[0] !== name && (
            <PropertyRow label={t`E-mail`} value={contact.emails[0]} title={contact.emails[0]} />
          )}
        </PropertyGroup>
      )}
      <PropertyGroup title={t`Feedback`} testId="feedback-info">
        <PropertyRow label={t`Status`} value={text.statusOf(c.status, c.kind)} />
        <PropertyRow label={t`Progress`} value={progress ? text.progress[progress] : t`None`} />
        {inbox && (
          <PropertyRow
            label={t`Product`}
            icon={<Dot color={inbox.branding.color} className="size-1.75 rounded-full" />}
            value={inbox.name}
          />
        )}
        <PropertyRow label={t`Started`} value={formatDateTime(c.created_at, i18n.locale)} />
      </PropertyGroup>
      {contact?.activity && (
        <PropertyGroup title={t`From this person`} testId="feedback-person">
          <PropertyRow
            label={t`Conversations`}
            value={fmt.format(contact.activity.conversations)}
            to={`/contacts/${contact.id}`}
          />
          <PropertyRow label={t`Open`} value={fmt.format(contact.activity.open_conversations)} />
        </PropertyGroup>
      )}
      {c.feedback && <DeviceGroup c={c} f={c.feedback} />}
    </PropertiesPanel>
  )
}

export function FeedbackPage({ id }: { id: string }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const thread = params.get("thread") === "1"
  const conversation = useConversation(id)
  const c = conversation.data
  const title = c ? ((c.feedback?.text || c.subject).trim().split("\n")[0] ?? "") : ""
  useLayoutEffect(() => {
    window.scrollTo({ top: 0 })
  }, [id, thread])
  const back = thread ? { label: t`Feedback`, to: `/feedback/${id}` } : { label: t`Feedback`, to: feedbackBack() }
  useHotkeys({ Escape: () => navigate(back.to) })
  return (
    <TopSlotProvider value={slot}>
      <DetailLayout
        testId="feedback-page"
        fill={thread}
        header={
          <PageHeader
            crumbs={[
              { label: t`Feedback`, to: feedbackBack(), testId: "top-back" },
              ...(thread ? [{ label: title || t`Feedback`, to: `/feedback/${id}` }, { label: t`Conversation` }] : []),
              ...(!thread ? [{ label: title || "…" }] : []),
            ]}
            actions={<span ref={setSlot} className="flex items-center gap-1" />}
            testId="detail-header"
          />
        }
        panel={c && !thread ? <DetailInfo c={c} /> : undefined}
      >
        {thread ? (
          <ChatView key={id} id={id} flat panel={false} inlinePanel={false} onPanel={() => {}} />
        ) : conversation.isPending ? (
          <div aria-busy>
            <ListSkeleton rows={3} />
          </div>
        ) : c ? (
          <Detail key={c.id} c={c} onReply={() => navigate(`/feedback/${c.id}?thread=1`)} />
        ) : (
          <ErrorLine error={conversation.error} />
        )}
      </DetailLayout>
    </TopSlotProvider>
  )
}
