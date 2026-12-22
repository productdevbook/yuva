import { plural } from "@lingui/core/macro"
import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, ZapIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { Box } from "@/features/broadcasts/Box"
import { broadcastLink } from "@/features/broadcasts/link"
import { useScoped } from "@/features/broadcasts/useScoped"
import { useEnumText } from "@/lib/enums"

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

export function TriggeredListPage() {
  const { t } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const dash = <span className="text-muted-foreground">—</span>
  const started = (b: Broadcast) => b.state !== "draft"
  const share = (b: Broadcast, n: number) =>
    !started(b) || b.counts.sent === 0 ? (
      dash
    ) : (
      <>
        {percent(n / b.counts.sent)}
        <span className="ms-1.5 text-xs text-muted-foreground">{num(n)}</span>
      </>
    )
  return (
    <BroadcastListPage
      kind="triggered"
      label={t`Triggered e-mails`}
      head={t`Triggered e-mail`}
      intro={
        <Trans>
          When someone signs in for the first time, joins a list or starts to match a condition, one e-mail goes to them
          after the delay you pick.
        </Trans>
      }
      note={<Trans>Rates are of the e-mails sent. Yuva counts clicks and replies; it does not track opens.</Trans>}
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
          key: "waiting",
          head: t`Waiting`,
          from: "md",
          cell: (b) => (started(b) && b.state !== "cancelled" ? num(b.counts.waiting ?? 0) : dash),
        },
        {
          key: "sent",
          head: t({ message: "Sent", context: "broadcast state" }),
          from: "sm",
          cell: (b) => (started(b) ? num(b.counts.sent) : dash),
        },
        { key: "replies", head: t`Replied`, from: "md", cell: (b) => share(b, b.counts.replied) },
        {
          key: "clicks",
          head: t`Clicked`,
          from: "md",
          cell: (b) =>
            b.click_tracking ? share(b, b.counts.clicked) : <span className="text-muted-foreground">{t`off`}</span>,
        },
      ]}
    />
  )
}
