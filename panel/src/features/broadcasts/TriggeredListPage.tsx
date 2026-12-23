import { plural } from "@lingui/core/macro"
import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, ZapIcon } from "lucide-react"

import { Link } from "@hamur/adapter-react"
import { Suspense, useState } from "react"

import { SheetPage } from "@/components/SheetPage"
import { Button } from "@/components/ui/button"
import { useBroadcastAction } from "@/features/broadcasts/broadcastQueries"
import { broadcastLink } from "@/features/broadcasts/link"
import { useScoped } from "@/features/broadcasts/useScoped"
import { useEnumText } from "@/lib/enums"
import { useErrorText } from "@/lib/errors"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

import { BroadcastListPage } from "@/features/broadcasts/BroadcastListPage"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { sentenceCase, useTriggerSentence } from "@/features/broadcasts/trigger"
import type { Broadcast, BroadcastState } from "@/lib/api"

const TriggeredReportBox = lazy(() =>
  import("@/features/broadcasts/TriggeredReportBox").then((m) => ({ default: m.TriggeredReportBox }))
)

const STATES: Record<string, BroadcastState[]> = {
  active: ["active", "scheduled"],
  paused: ["paused"],
}

function About({ b }: { b: Broadcast }) {
  const { i18n } = useLingui()
  return sentenceCase(useTriggerSentence(b), i18n.locale)
}

function Paused({ items }: { items: Broadcast[] }) {
  const at = useScoped()
  const text = useEnumText()
  const b = items.find((x) => x.state === "paused" && x.pause_reason && x.pause_reason !== "member")
  if (!b?.pause_reason) return null
  const name = b.name
  const waiting = b.counts.waiting ?? 0
  return (
    <div className="y-note">
      <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p>
        <b>
          <Trans>{name} paused itself</Trans>
        </b>{" "}
        {text.pauseReason[b.pause_reason]}{" "}
        {waiting > 0 && <Plural value={waiting} one="# person is waiting." other="# people are waiting." />}{" "}
        <Link className="y-lk" to={at(broadcastLink(b.id))}>
          <Trans>Review</Trans>
        </Link>
      </p>
    </div>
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
  const { t, i18n } = useLingui()
  const [results, setResults] = useState(false)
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
    <>
      <BroadcastListPage
        kind="triggered"
        label={t`Triggered e-mails`}
        head={t`Triggered e-mail`}
        intro={t`E-mails that go out on their own when someone does something.`}
        unit={(n) => plural(n, { one: "# triggered e-mail", other: "# triggered e-mails" })}
        notice={(items) => <Paused items={items} />}
        menu={[{ label: t`Results`, onSelect: () => setResults(true) }]}
        create={t`New broadcast`}
        search={t`Broadcast name`}
        empty={{ icon: <ZapIcon />, title: <Trans>No triggered e-mails yet</Trans> }}
        emptyText={<Trans>Paused broadcasts show here.</Trans>}
        views={[
          ["all", t`All`],
          ["active", t`Active`],
          ["paused", t`Paused`],
        ]}
        matches={(view, b) => view === "all" || STATES[view].includes(b.state)}
        about={About}
        optional={["waiting", "sent"]}
        sorts={{
          name: { by: (b) => b.name.toLocaleLowerCase(i18n.locale) },
          enrolled: { by: (b) => b.counts.enrolled ?? 0, desc: true },
        }}
        figures={[
          {
            key: "enrolled",
            head: t({ message: "Joined", context: "column of people" }),
            width: "100px",
            num: true,
            cell: (b) => (started(b) ? plural(b.counts.enrolled ?? 0, { one: "# person", other: "# people" }) : dash),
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
            head: t({ message: "Clicked", context: "column of people" }),
            width: "110px",
            num: true,
            phone: false,
            cell: (b) =>
              b.click_tracking ? share(b, b.counts.clicked) : <span className="text-ink-quiet">{t`off`}</span>,
          },
          {
            key: "replies",
            head: t({ message: "Replied", context: "column of people" }),
            width: "80px",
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
                  width: "120px",
                  phone: false as const,
                  cell: (b: Broadcast) => <Switch b={b} />,
                },
              ]
            : []),
        ]}
      />
      {results && (
        <SheetPage title={<Trans>Results</Trans>} onClose={() => setResults(false)}>
          <Suspense fallback={null}>
            <TriggeredReportBox />
          </Suspense>
        </SheetPage>
      )}
    </>
  )
}
