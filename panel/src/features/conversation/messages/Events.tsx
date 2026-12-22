import { Plural, Trans, useLingui } from "@lingui/react/macro"
import {
  ActivityIcon,
  ArrowRightLeftIcon,
  CircleDotIcon,
  FlagIcon,
  MergeIcon,
  SplitIcon,
  MailIcon,
  MailMinusIcon,
  ShieldAlertIcon,
  SparklesIcon,
  StarIcon,
  TagIcon,
  UserRoundIcon,
  UsersRoundIcon,
  WandSparklesIcon,
} from "lucide-react"
import { Fragment, useState } from "react"
import { Link } from "@hamur/adapter-react"

import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"
import { useAuthorName, type ThreadContext } from "@/features/conversation/messages/context"
import { Time } from "@/features/conversation/messages/parts"
import { authorKey } from "@/features/conversation/messages/rows"
import { RuleText } from "@/features/conversation/messages/RuleText"
import { RatingMark } from "@/features/conversation/rating"
import { useReasonText } from "@/features/settings/ai/reasons"
import type { Message } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useSession } from "@/lib/session"
import { memberName, useTeams } from "@/lib/workspace"

type Props = { m: Message; ctx: ThreadContext }

const automatic = (m: Message) => m.author.type === "bot" || !!m.author.via || !!m.rule

function Other({ id, children }: { id?: string; children: React.ReactNode }) {
  return id ? (
    <Link to={`/inbox/${id}`} className="underline underline-offset-4 hover:text-foreground">
      {children}
    </Link>
  ) : (
    children
  )
}

function EventText({ m, ctx }: Props) {
  const { t } = useLingui()
  const text = useEnumText()
  const reasonText = useReasonText()
  const me = useSession().membership.member_id
  const teams = useTeams().data
  const e = m.event
  if (!e) return null
  switch (e.type) {
    case "assigned": {
      if (e.assignee_id === me) return e.auto ? t`Assigned to you automatically` : t`Assigned to you`
      const member = e.assignee_id ? ctx.members.get(e.assignee_id) : undefined
      const assignee = member ? memberName(member) : t`Deleted member`
      return e.auto ? <Trans>Assigned automatically to {assignee}</Trans> : <Trans>Assigned to {assignee}</Trans>
    }
    case "unassigned":
      return e.auto ? <Trans>Unassigned automatically</Trans> : <Trans>Unassigned</Trans>
    case "team_assigned": {
      if (e.team_id && !teams) return t`Team`
      const team = teams?.find((x) => x.id === e.team_id)?.name ?? t`Another team`
      return `${t`Team`}: ${e.team_id ? team : t`None`}`
    }
    case "status_changed": {
      const status = text.statusOf(e.status ?? "open", ctx.feedback ? "feedback" : undefined)
      return <Trans>Status: {status}</Trans>
    }
    case "labels_changed": {
      const pills = (ids: string[] | undefined, gone: boolean) =>
        (ids ?? []).map((id) => {
          const l = ctx.labels.find((x) => x.id === id)
          return (
            <span
              key={id}
              className={`mx-0.5 inline-flex items-center gap-1.5 rounded-full border bg-background px-2 align-middle text-xs leading-5 font-medium text-foreground ${gone ? "line-through opacity-70" : ""}`}
            >
              <span aria-hidden className="size-2 rounded-full" style={{ background: l?.color }} />
              {l?.name ?? "?"}
            </span>
          )
        })
      if (!e.removed_labels?.length)
        return (
          <>
            {pills(e.added_labels, false)} {t`added`}
          </>
        )
      if (!e.added_labels?.length)
        return (
          <>
            {pills(e.removed_labels, true)} {t`removed`}
          </>
        )
      return (
        <>
          {pills(e.added_labels, false)} {t`added`}, {pills(e.removed_labels, true)} {t`removed`}
        </>
      )
    }
    case "rated":
      return e.rating && <RatingMark rating={e.rating} />
    case "broadcast_reply": {
      const { broadcast } = e
      if (!broadcast) return <Trans>Reply to a broadcast</Trans>
      const name = broadcast.name
      return (
        <Trans>
          Reply to <Link to={`/broadcasts/${broadcast.id}`}>{name}</Link>
        </Trans>
      )
    }
    case "feedback_progress":
      return `${t`Progress`}: ${e.feedback_progress ? text.progress[e.feedback_progress] : t`None`}`
    case "macro_applied": {
      const macro = `${t`Macro`}: ${e.macro?.name ?? ""}`
      return e.skipped?.includes("assignee") ? `${macro} (${t`assignee skipped`})` : macro
    }
    case "rule_applied": {
      const rule = m.rule?.name ?? ""
      const types = (e.actions ?? []).filter((a) => a.result === "applied").map((a) => a.type)
      return types.length > 0 ? (
        <RuleText rule={rule} types={types} />
      ) : (
        <Trans>Rule {rule} ran, nothing needed changing</Trans>
      )
    }
    case "moved": {
      const from = ctx.inboxes.find((i) => i.id === e.previous_inbox_id)?.name ?? t`another inbox`
      return <Trans>Moved from {from}</Trans>
    }
    case "merged": {
      const n = e.source_count ?? 1
      return <Plural value={n} one="Merged # conversation into this one" other="Merged # conversations into this one" />
    }
    case "split_from":
      return (
        <Other id={e.conversation_id}>
          <Trans>Split from another conversation</Trans>
        </Other>
      )
    case "split_to":
      return (
        <Other id={e.conversation_id}>
          <Trans>Split messages into a new conversation</Trans>
        </Other>
      )
    case "transcript_sent": {
      const { email } = e
      return email ? <Trans>Sent a transcript to {email}</Trans> : <Trans>Sent a transcript</Trans>
    }
    case "spam_flagged":
      switch (e.spam_reason) {
        case "dmarc":
          return <Trans>Marked as spam automatically: the sender could not be verified</Trans>
        case "brand":
          return <Trans>Marked as spam automatically: the name is a known brand’s, but the address is not</Trans>
        case "relay":
          return <Trans>Marked as spam automatically: the mail server marked it</Trans>
        default:
          return <Trans>Marked as spam automatically</Trans>
      }
    case "unsubscribed":
      return <Trans>Unsubscribed from the sender’s mailing list</Trans>
    case "ai_handed_over": {
      const reason = reasonText(e.ai_reason)
      return reason ? `${t`Handed over to the team`}: ${reason}` : t`Handed over to the team`
    }
    case "ai_stopped":
      return <Trans>Stopped the AI agent</Trans>
    default:
      return null
  }
}

function Actor({ m, ctx }: Props) {
  const { t } = useLingui()
  const me = useSession().membership.member_id
  const author = useAuthorName(m, ctx)
  const type = m.event?.type
  if (m.event?.auto || type === "rule_applied" || type === "broadcast_reply") return null
  if (m.author.type === "system" && !m.rule) return null
  const name = m.author.member_id === me && !m.author.via ? t`You` : author
  return name.trim() ? (
    <>
      <span className="font-medium text-foreground">{name}</span>{" "}
    </>
  ) : null
}

const ICONS: Record<string, React.ReactNode> = {
  assigned: <UserRoundIcon />,
  unassigned: <UserRoundIcon />,
  team_assigned: <UsersRoundIcon />,
  status_changed: <CircleDotIcon />,
  labels_changed: <TagIcon />,
  rated: <StarIcon />,
  feedback_progress: <FlagIcon />,
  macro_applied: <WandSparklesIcon />,
  moved: <ArrowRightLeftIcon />,
  merged: <MergeIcon />,
  split_from: <SplitIcon />,
  split_to: <SplitIcon />,
  transcript_sent: <MailIcon />,
  spam_flagged: <ShieldAlertIcon />,
  unsubscribed: <MailMinusIcon />,
  ai_stopped: <SparklesIcon />,
}

export function EventRow({
  icon,
  children,
  time,
  ...props
}: { icon: React.ReactNode; time?: string } & React.ComponentProps<"div">) {
  return (
    <div className="flex items-center gap-3 text-sm text-muted-foreground" {...props}>
      <span className="grid size-8 shrink-0 place-items-center rounded-full border bg-background text-muted-foreground max-sm:size-6 [&_svg]:size-4 max-sm:[&_svg]:size-3.5">
        {icon}
      </span>
      <span className="min-w-0 leading-6">
        {children}
        {time && (
          <>
            {" · "}
            <Time iso={time} />
          </>
        )}
      </span>
    </div>
  )
}

function AutomaticLine({ m, ctx }: Props) {
  return (
    <TraceLine>
      <TraceIcon>
        <SparklesIcon />
      </TraceIcon>
      <TraceTitle>
        <Actor m={m} ctx={ctx} />
        <EventText m={m} ctx={ctx} />
      </TraceTitle>
      <TraceDescription>
        <Time iso={m.created_at} />
      </TraceDescription>
    </TraceLine>
  )
}

export function EventLine({ m, ctx }: Props) {
  if (automatic(m))
    return (
      <Trace>
        <AutomaticLine m={m} ctx={ctx} />
      </Trace>
    )
  return (
    <EventRow icon={ICONS[m.event?.type ?? ""] ?? <ActivityIcon />} time={m.created_at}>
      <Actor m={m} ctx={ctx} />
      <EventText m={m} ctx={ctx} />
    </EventRow>
  )
}

function Summary({ items, ctx }: { items: Message[]; ctx: ThreadContext }) {
  return items.map((m, i) => {
    const same = i > 0 && authorKey(items[i - 1]) === authorKey(m)
    return (
      <Fragment key={m.id}>
        {i > 0 && (same ? ", " : "; ")}
        {!same && <Actor m={m} ctx={ctx} />}
        <EventText m={m} ctx={ctx} />
      </Fragment>
    )
  })
}

export function EventLines({ items, ctx }: { items: Message[]; ctx: ThreadContext }) {
  const [open, setOpen] = useState(false)
  if (items.length === 1) return <EventLine m={items[0]} ctx={ctx} />
  const lines = items.map((m) => <EventLine key={m.id} m={m} ctx={ctx} />)
  if (items.every(automatic))
    return (
      <Trace>
        <TraceCollapsible>
          <TraceCollapsibleTrigger>
            <TraceLine>
              <TraceIcon>
                <SparklesIcon />
              </TraceIcon>
              <TraceTitle>
                <Summary items={items} ctx={ctx} />
              </TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>{lines}</TraceCollapsibleContent>
        </TraceCollapsible>
      </Trace>
    )
  return (
    <div className="flex flex-col gap-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="text-start">
        <EventRow icon={<ActivityIcon />} time={items[items.length - 1].created_at}>
          <Summary items={items} ctx={ctx} />
        </EventRow>
      </button>
      {open && lines}
    </div>
  )
}
