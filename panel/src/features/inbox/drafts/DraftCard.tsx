import { Trans, useLingui } from "@lingui/react/macro"
import { BotIcon, CalendarIcon, CircleAlertIcon, MessageSquareIcon, SendIcon, SparklesIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { Link } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useDraftActions } from "@/features/conversation/queries"
import { Watching } from "@/features/inbox/ConversationRow"
import { Dot, RowProduct } from "@/features/inbox/Row"
import type { DraftItem } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useErrorText } from "@/lib/errors"
import { formatDuration, formatRelative, formatWhen } from "@/lib/format"
import { lazy } from "@/lib/lazy"
import { useMinute } from "@/lib/sla"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { memberName, useMemberMap } from "@/lib/workspace"

const PickTimeDialog = lazy(() => import("@/components/SendLater").then((m) => ({ default: m.PickTimeDialog })))

function WaitingFor({ since }: { since: string }) {
  const { t, i18n } = useLingui()
  const seconds = Math.max(60, (useMinute() - Date.parse(since)) / 1000)
  const spoken = formatDuration(seconds, i18n.locale)
  return <span className="shrink-0">{t`waiting ${spoken}`}</span>
}

export function DraftCard({
  x,
  to,
  edit,
  current,
  onDiscard,
}: {
  x: DraftItem
  to: string
  edit: string
  current: boolean
  onDiscard: (x: DraftItem) => void
}) {
  const { t, i18n } = useLingui()
  const errorText = useErrorText()
  const text = useEnumText()
  const me = useSession().membership.member_id
  const members = useMemberMap()
  const { send, reschedule } = useDraftActions()
  const [timing, setTiming] = useState(false)
  const d = x.draft
  const a = d.author
  const member = a.member_id ? members.get(a.member_id) : undefined
  const name = a.type === "bot" ? a.name || t`Bot` : member ? memberName(member) : a.name || t`Deleted member`
  const mine = a.type === "member" && a.member_id === me
  const via = a.via ?? ""
  const ago = formatRelative(d.created_at, i18n.locale)
  const when = d.scheduled_at ? formatWhen(d.scheduled_at, i18n.locale) : ""
  const failed = !!d.send_error
  const who = x.conversation.contact.name || x.conversation.contact.email || t`Unknown sender`
  const status = x.conversation.status
  const go = () =>
    send.mutate(d, {
      onSuccess: () => toast(t`Sent to ${who}`),
      onError: (e) => toast(errorText(e)),
    })
  return (
    <article
      data-row-id={d.id}
      aria-current={current ? "true" : undefined}
      className={cn("flex gap-3 border-t px-4 py-4 first:border-t-0", failed && "bg-late/5", current && "bg-muted/70")}
    >
      {a.type === "bot" ? (
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-chart-1/10 text-chart-1">
          <BotIcon className="size-4" />
        </span>
      ) : (
        <PersonAvatar name={name} />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">{name}</span>
          {a.type === "bot" ? (
            <Badge variant="secondary">
              <Trans>Bot</Trans>
            </Badge>
          ) : via ? (
            <Badge variant="outline">
              <SparklesIcon data-icon="inline-start" />
              {t`with ${via}`}
            </Badge>
          ) : (
            mine && (
              <Badge variant="secondary">
                <Trans>You</Trans>
              </Badge>
            )
          )}
          <span className="text-[13px] text-muted-foreground">
            {when ? t`scheduled for ${when}` : t`wrote ${ago}`}
            {mine && !when && (
              <>
                {" · "}
                <Trans>only you see it</Trans>
              </>
            )}
          </span>
          {failed && (
            <Badge variant="destructive">
              <Trans>Not sent</Trans>
            </Badge>
          )}
          <span className="ms-auto flex items-center gap-1">
            <Watching id={x.conversation.id} />
            {failed && d.scheduled_at ? (
              <Button variant="outline" size="sm" onClick={() => setTiming(true)}>
                <CalendarIcon data-icon="inline-start" />
                <Trans>Schedule again</Trans>
              </Button>
            ) : (
              <Button variant="outline" size="sm" disabled={send.isPending} onClick={go}>
                <SendIcon data-icon="inline-start" />
                <Trans>Send</Trans>
              </Button>
            )}
            <LinkButton variant="ghost" size="sm" to={edit}>
              <Trans>Edit</Trans>
            </LinkButton>
            <Button variant="ghost" size="sm" className="text-destructive" onClick={() => onDiscard(x)}>
              <Trans>Delete</Trans>
            </Button>
          </span>
        </div>
        <Link
          to={to}
          className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MessageSquareIcon aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate font-medium text-foreground">{x.conversation.subject.trim() || who}</span>
          {x.conversation.subject.trim() && (
            <>
              <Dot />
              <span className="shrink-0 truncate">{who}</span>
            </>
          )}
          <RowProduct inboxId={x.conversation.inbox_id} />
          {x.conversation.waiting_since && (
            <>
              <Dot />
              <WaitingFor since={x.conversation.waiting_since} />
            </>
          )}
          {status !== "open" && (
            <>
              <Dot />
              <span className="shrink-0">{text.status[status]}</span>
            </>
          )}
        </Link>
        {d.send_error && (
          <p className="flex items-start gap-1.5 text-[13px] text-late">
            <CircleAlertIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            {d.send_error.detail}
          </p>
        )}
        <blockquote className="line-clamp-4 border-s-2 ps-3 text-sm whitespace-pre-line" dir="auto">
          {[d.kind === "forward" && d.forward?.to.join(", "), d.body].filter(Boolean).join("\n")}
        </blockquote>
      </div>
      {timing && (
        <Suspense fallback={null}>
          <PickTimeDialog
            title={<Trans>Schedule again</Trans>}
            confirm={<Trans>Schedule</Trans>}
            onPick={(at) => {
              const later = formatWhen(at, i18n.locale)
              reschedule.mutate(
                { m: d, at },
                {
                  onSuccess: () => toast(t`Scheduled for ${later}`),
                  onError: (e) => toast(errorText(e)),
                }
              )
            }}
            onClose={() => setTiming(false)}
          />
        </Suspense>
      )}
    </article>
  )
}
