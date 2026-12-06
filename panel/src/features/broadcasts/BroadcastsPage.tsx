import { Trans, useLingui } from "@lingui/react/macro"
import { MegaphoneIcon } from "lucide-react"
import { Link } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { isActive, useBroadcastAction } from "@/features/broadcasts/broadcastQueries"
import { BroadcastListPage } from "@/features/broadcasts/BroadcastListPage"
import { BroadcastProgress } from "@/features/broadcasts/BroadcastState"
import { channelLink } from "@/features/broadcasts/deliverability"
import { broadcastLink } from "@/features/broadcasts/link"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { senderState } from "@/features/broadcasts/sender"
import { inView, progressOf, VIEWS, whenOf, type BroadcastView } from "@/features/broadcasts/state"
import { useListNames } from "@/features/broadcasts/trigger"
import { useScoped } from "@/features/broadcasts/useScoped"
import type { Broadcast } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatDateTime, formatShort } from "@/lib/format"
import { useProductInbox } from "@/lib/products"
import { useSession } from "@/lib/session"

function About({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  const listName = useListNames(b.inbox_id)
  return b.audience.list_ids.map(listName).join(" + ") || b.subject || t`No subject yet`
}

function SendingNow({ b }: { b: Broadcast }) {
  const at = useScoped()
  const { canManage } = useSession()
  const num = useNumber()
  const text = useEnumText()
  const action = useBroadcastAction(b.id)
  const { done, total } = progressOf(b)
  const sent = num(done)
  const all = num(total)
  const paused = b.state === "paused"
  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Link
          to={at(broadcastLink(b.id))}
          className="min-w-0 truncate font-medium underline-offset-4 hover:underline"
          dir="auto"
        >
          {b.name}
        </Link>
        <span className="text-muted-foreground tabular-nums">
          {b.state === "preparing" ? (
            text.broadcastState.preparing
          ) : (
            <>
              {text.broadcastState[b.state]}
              {" · "}
              <Trans>
                {sent} of {all} done
              </Trans>
            </>
          )}
        </span>
        {canManage && b.state !== "preparing" && (
          <Button
            variant="outline"
            size="sm"
            className="ms-auto"
            disabled={action.isPending}
            onClick={() => action.mutate(paused ? "resume" : "pause")}
          >
            {paused ? <Trans>Resume</Trans> : <Trans>Pause</Trans>}
          </Button>
        )}
      </div>
      <BroadcastProgress b={b} />
      <ErrorAlert error={action.error} />
    </section>
  )
}

function SenderLine({ inboxId }: { inboxId: string }) {
  const channel = useInboxChannels(inboxId).data?.find((c) => c.kind === "email" && senderState(c) === "ready")
  if (!channel?.email) return null
  const address = channel.email.from_address || channel.email.address
  return (
    <p className="text-sm text-muted-foreground">
      <Trans>
        Sending from <span dir="ltr">{address}</span>
      </Trans>
      {" · "}
      <Link to={channelLink(inboxId, channel.id, "deliverability")} className="underline underline-offset-4">
        <Trans>Deliverability</Trans>
      </Link>
    </p>
  )
}

export function BroadcastsPage() {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const inbox = useProductInbox()
  const names: Record<BroadcastView, string> = {
    all: t`All`,
    drafts: t`Drafts`,
    scheduled: t`Scheduled`,
    sent: t({ message: "Sent", context: "broadcast state" }),
  }
  const sent = (b: Broadcast) => b.counts.sent > 0
  return (
    <BroadcastListPage
      kind="once"
      label={t`Broadcasts`}
      create={t`New broadcast`}
      search={t`Search broadcasts`}
      empty={{ icon: <MegaphoneIcon />, title: <Trans>No broadcasts yet</Trans> }}
      views={VIEWS.map((v) => [v, names[v]])}
      matches={inView}
      about={About}
      above={(items) => {
        const b = items.find(isActive)
        return (
          <>
            <SenderLine inboxId={inbox} />
            {b && <SendingNow b={b} />}
          </>
        )
      }}
      figures={[
        {
          key: "people",
          head: t`People`,
          from: "sm",
          cell: (b) => b.counts.recipients > 0 && num(b.counts.recipients),
        },
        { key: "replies", head: t`Replies`, from: "md", cell: (b) => sent(b) && num(b.counts.replied) },
        {
          key: "clicks",
          head: t`Clicked`,
          help: t`Yuva counts clicks and replies. It does not track opens.`,
          from: "md",
          cell: (b) => sent(b) && b.click_tracking && percent(b.counts.clicked / b.counts.sent),
        },
        {
          key: "when",
          head: t`Date`,
          from: "sm",
          cell: (b) => {
            const at = whenOf(b)
            return (
              at && (
                <time dateTime={at} title={formatDateTime(at, i18n.locale)} className="text-muted-foreground">
                  {formatShort(at, i18n.locale)}
                </time>
              )
            )
          },
        },
      ]}
    />
  )
}
