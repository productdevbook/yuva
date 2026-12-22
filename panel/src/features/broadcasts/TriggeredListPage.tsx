import { plural } from "@lingui/core/macro"
import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, ZapIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { Box } from "@/features/broadcasts/Box"
import { useBroadcastAction } from "@/features/broadcasts/broadcastQueries"
import { broadcastLink } from "@/features/broadcasts/link"
import { useScoped } from "@/features/broadcasts/useScoped"
import { useEnumText } from "@/lib/enums"
import { useErrorText } from "@/lib/errors"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

import { TriggeredReportBox } from "@/features/broadcasts/TriggeredReportBox"
import { BroadcastListPage } from "@/features/broadcasts/BroadcastListPage"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { sentenceCase, useTriggerSentence } from "@/features/broadcasts/trigger"
import type { Broadcast, BroadcastState } from "@/lib/api"

const STATES: Record<string, BroadcastState[]> = {
  active: ["active", "scheduled"],
  paused: ["paused"],
  drafts: ["draft"],
  stopped: ["cancelled", "failed"],
}

function About({ b }: { b: Broadcast }) {
  const { t, i18n } = useLingui()
  const basis = b.trigger?.basis === "marketing" ? t`Marketing` : t`Service mail`
  const n = b.audience.conditions.length + b.audience.rules.length
  return [
    sentenceCase(useTriggerSentence(b), i18n.locale),
    basis,
    n > 0 && plural(n, { one: "# condition", other: "# conditions" }),
  ]
    .filter(Boolean)
    .join(" · ")
}

function Paused({ items }: { items: Broadcast[] }) {
  const at = useScoped()
  const text = useEnumText()
  const b = items.find((x) => x.state === "paused" && x.pause_reason && x.pause_reason !== "member")
  if (!b?.pause_reason) return null
  const name = b.name
  const waiting = b.counts.waiting ?? 0
  return (
    <Box
      tone="late"
      className="bg-late/5"
      foot={
        <LinkButton className="ms-auto" to={at(broadcastLink(b.id))}>
          <Trans>Review</Trans>
        </LinkButton>
      }
    >
      <div className="flex items-start gap-3 p-4 text-sm">
        <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-late" />
        <p className="flex flex-col gap-1">
          <span className="font-medium">
            <Trans>{name} paused itself</Trans>
          </span>
          <span className="text-muted-foreground">
            {text.pauseReason[b.pause_reason]}{" "}
            {waiting > 0 && <Plural value={waiting} one="# person is waiting." other="# people are waiting." />}
          </span>
        </p>
      </div>
    </Box>
  )
}

function Switch({ b }: { b: Broadcast }) {
  const errorText = useErrorText()
  const action = useBroadcastAction(b.id)
  if (b.state !== "active" && b.state !== "paused") return null
  const paused = b.state === "paused"
  return (
    <span className="relative z-1 flex justify-end">
      <Button
        variant="outline"
        size="sm"
        disabled={action.isPending}
        onClick={() => action.mutate(paused ? "resume" : "pause", { onError: (e) => toast(errorText(e)) })}
      >
        {paused ? <Trans>Resume</Trans> : <Trans>Pause</Trans>}
      </Button>
    </span>
  )
}

export function TriggeredListPage() {
  const { t } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const { canManage } = useSession()
  const dash = <span className="text-ink-quiet">–</span>
  const started = (b: Broadcast) => b.state !== "draft"
  const share = (b: Broadcast, n: number) =>
    !started(b) || b.counts.sent === 0 ? (
      dash
    ) : (
      <>
        {num(n)} <span className="text-xs text-ink-quiet">{percent(n / b.counts.sent)}</span>
      </>
    )
  return (
    <BroadcastListPage
      kind="triggered"
      label={t`Triggered e-mails`}
      head={t`Triggered e-mail`}
      intro={t`E-mails that go out on their own when someone does something. Yuva counts clicks and replies; it does not track opens.`}
      unit={(n) => plural(n, { one: "# triggered e-mail", other: "# triggered e-mails" })}
      above={(items) => (
        <>
          <Paused items={items} />
          <TriggeredReportBox />
        </>
      )}
      create={t`New triggered e-mail`}
      search={t`Search triggered e-mails`}
      empty={{ icon: <ZapIcon />, title: <Trans>No triggered e-mails yet</Trans> }}
      views={[
        ["all", t`All`],
        ["active", t`Active`],
        ["paused", t`Paused`],
        ["drafts", t`Drafts`],
        ["stopped", t`Stopped`],
      ]}
      matches={(view, b) => view === "all" || STATES[view].includes(b.state)}
      about={About}
      figures={[
        {
          key: "enrolled",
          head: t`Joined`,
          width: "minmax(80px,0.7fr)",
          num: true,
          phone: false,
          cell: (b) => (started(b) ? num(b.counts.enrolled ?? 0) : dash),
        },
        {
          key: "waiting",
          head: t`Waiting`,
          width: "minmax(72px,0.6fr)",
          num: true,
          from: "xl",
          phone: false,
          cell: (b) => (started(b) && b.state !== "cancelled" ? num(b.counts.waiting ?? 0) : dash),
        },
        {
          key: "sent",
          head: t({ message: "Sent", context: "broadcast state" }),
          width: "minmax(72px,0.6fr)",
          num: true,
          from: "lg",
          phone: false,
          cell: (b) => (started(b) ? num(b.counts.sent) : dash),
        },
        {
          key: "clicks",
          head: t`Clicked`,
          width: "minmax(104px,0.8fr)",
          num: true,
          cell: (b) =>
            b.click_tracking ? share(b, b.counts.clicked) : <span className="text-ink-quiet">{t`off`}</span>,
        },
        {
          key: "replies",
          head: t`Replied`,
          width: "minmax(64px,0.5fr)",
          num: true,
          from: "md",
          phone: false,
          cell: (b) => (started(b) && b.counts.sent > 0 ? num(b.counts.replied) : dash),
        },
        ...(canManage
          ? [
              {
                key: "switch",
                head: "",
                width: "96px",
                phone: false as const,
                cell: (b: Broadcast) => <Switch b={b} />,
              },
            ]
          : []),
      ]}
    />
  )
}
