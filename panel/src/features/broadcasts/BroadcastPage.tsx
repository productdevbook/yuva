import { Trans, useLingui } from "@lingui/react/macro"
import { InfoIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { Page } from "@/components/Page"
import { SheetPage } from "@/components/SheetPage"
import { Button } from "@/components/ui/button"
import { ActionProblem } from "@/features/broadcasts/ActionProblem"
import { useBroadcastTrail } from "@/features/broadcasts/BackToList"
import { Activity } from "@/features/broadcasts/Activity"
import { ASIDE_KEYS, BroadcastAside } from "@/features/broadcasts/BroadcastAside"
import { isActive, useBroadcastAction, type BroadcastAction } from "@/features/broadcasts/broadcastQueries"
import { BroadcastFacts } from "@/features/broadcasts/BroadcastFacts"
import { BroadcastLine } from "@/features/broadcasts/BroadcastLine"
import { BroadcastNav, useNeighbours } from "@/features/broadcasts/BroadcastNav"
import { ContentCard } from "@/features/broadcasts/ContentCard"
import { BroadcastState } from "@/features/broadcasts/BroadcastState"
import { Details } from "@/features/broadcasts/Details"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { Recipients } from "@/features/broadcasts/Recipients"
import { Report, ReportFigures } from "@/features/broadcasts/Report"
import { SendingBanner } from "@/features/broadcasts/SendingBanner"
import { StatusNotice } from "@/features/broadcasts/StatusNotice"
import { useDeletion } from "@/features/broadcasts/useDeletion"
import { useDuplication } from "@/features/broadcasts/useDuplication"
import { useScoped } from "@/features/broadcasts/useScoped"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { designLink } from "@/features/designs/designQueries"
import { useAddress } from "@/hooks/use-address"
import type { Broadcast } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { lazy } from "@/lib/lazy"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

const PaceDialog = lazy(() => import("@/features/broadcasts/SendingDialogs").then((m) => ({ default: m.PaceDialog })))
const HoursDialog = lazy(() => import("@/features/broadcasts/SendingDialogs").then((m) => ({ default: m.HoursDialog })))

const SHEETS = ["report", "recipients", "details", "activity"] as const
type Sheet = (typeof SHEETS)[number]

export function BroadcastPage({ b }: { b: Broadcast }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const at = useScoped()
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const [dialog, setDialog] = useState<"pace" | "hours" | null>(null)
  const [confirm, confirmation] = useConfirm()
  const [askDelete, deletion] = useDeletion(b)
  const duplicate = useDuplication(b)
  const action = useBroadcastAction(b.id)
  const trail = useBroadcastTrail(b)
  const neighbours = useNeighbours(b)
  const inboxZone = useInboxes().data?.find((i) => i.id === b.inbox_id)?.timezone
  const rate = useInboxChannels(b.inbox_id).data?.find((c) => c.id === b.channel_id)?.email?.broadcast_rate
  const scheduled = b.state === "scheduled"
  const sending = b.state === "sending" || b.state === "preparing"
  const paused = b.state === "paused"
  const live = scheduled || isActive(b)
  const { name } = b
  const sent = b.counts.sent > 0
  const sheets: [Sheet, string, string?][] = [
    ...(sent ? [["report", t`Report`, "r"] as [Sheet, string, string]] : []),
    ...(canManage ? [["recipients", t`Recipients`, "d"] as [Sheet, string, string]] : []),
    ["details", t`Details`, "b"],
    ["activity", t`Activity`],
  ]
  const sheet = sheets.find(([v]) => v === params.get("tab"))
  const open = (v: Sheet | "") => set({ tab: v })
  const run = (a: BroadcastAction) => action.mutate(a)
  const cancel = () =>
    confirm({
      title: <Trans>Cancel “{name}”?</Trans>,
      description: (
        <Trans>Sending stops within a few seconds and cannot start again. Mail that already went out stays sent.</Trans>
      ),
      confirm: <Trans>Cancel broadcast</Trans>,
      run: () => run("cancel"),
    })
  const main: PageAction | null = !canManage
    ? null
    : scheduled
      ? { id: "broadcast-unschedule", label: t`Back to draft`, keys: "u", run: () => run("unschedule") }
      : sending
        ? { id: "broadcast-pause", label: t`Pause`, keys: "p", run: () => run("pause") }
        : paused
          ? { id: "broadcast-pause", label: t`Resume`, keys: "p", run: () => run("resume") }
          : null
  const { design_id } = b
  const rest: PageAction[][] = !canManage
    ? []
    : [
        [
          ...(live
            ? [
                { id: "broadcast-pace", label: t`Change pace`, keys: "e", run: () => setDialog("pace") },
                { id: "broadcast-hours", label: t`Sending hours`, keys: "h", run: () => setDialog("hours") },
              ]
            : []),
          ...(design_id
            ? [
                {
                  id: "broadcast-design",
                  label: t`Open the design`,
                  keys: "o",
                  run: () => void navigate(at(designLink(design_id))),
                },
              ]
            : []),
          ...duplicate,
        ],
        live
          ? [{ id: "broadcast-cancel", label: t`Cancel broadcast`, keys: "X", run: cancel, destructive: true }]
          : [{ id: "broadcast-delete", label: t`Delete`, run: askDelete, destructive: true }],
      ]
  const sections: PageAction[] = sheets.map(([v, label, key]) => ({
    id: `broadcast-open-${v}`,
    label,
    keys: key,
    run: () => open(v),
  }))
  usePageActions({
    title: t`Broadcast`,
    actions: [...(main ? [main] : []), ...rest.flat(), ...neighbours.actions, ...sections],
  })
  return (
    <Page
      title={name}
      crumbs={{ trail, name, badges: <BroadcastState b={b} /> }}
      sub={<BroadcastLine b={b} />}
      page="Broadcast"
      aside={<BroadcastFacts b={b} />}
      actions={
        <>
          <BroadcastNav prev={neighbours.prev} next={neighbours.next} />
          {main && (
            <Button
              variant={paused ? "default" : "outline"}
              disabled={action.isPending}
              title={`${main.label} (${main.keys})`}
              onClick={main.run}
            >
              {main.label}
            </Button>
          )}
          <ActionMenu outline keys={!sheet} groups={[sections, ...rest]} />
        </>
      }
    >
      <StatusNotice />
      <ActionProblem b={b} error={action.error} />
      {scheduled || sending ? (
        <div className="y-note y-in">
          <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <SendingBanner b={b} />
          </div>
        </div>
      ) : (
        <SendingBanner b={b} />
      )}
      {sent && <ReportFigures b={b} />}
      <ContentCard
        inboxId={b.inbox_id}
        channelId={b.channel_id}
        designId={b.design_id}
        subject={b.subject}
        preheader={b.preheader ?? ""}
        canEditDesign={canManage}
      />
      {sheet && (
        <SheetPage title={sheet[1]} onClose={() => open("")}>
          {sheet[0] === "report" && <Report b={b} />}
          {sheet[0] === "recipients" && <Recipients b={b} />}
          {sheet[0] === "details" && (
            <>
              <Details b={b} without={[...ASIDE_KEYS, "created", "scheduled", "test"]} />
              <BroadcastAside b={b} rest />
            </>
          )}
          {sheet[0] === "activity" && <Activity b={b} />}
        </SheetPage>
      )}
      <Suspense fallback={null}>
        {dialog === "pace" && <PaceDialog b={b} rate={rate} onClose={() => setDialog(null)} />}
        {dialog === "hours" && <HoursDialog b={b} inboxZone={inboxZone} onClose={() => setDialog(null)} />}
      </Suspense>
      {confirmation}
      {deletion}
    </Page>
  )
}
