import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { PanelDialog } from "@/components/PanelDialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { BackToList } from "@/features/broadcasts/BackToList"
import { ASIDE_KEYS, BroadcastAside } from "@/features/broadcasts/BroadcastAside"
import { problemOf, useBroadcastAction } from "@/features/broadcasts/broadcastQueries"
import { BroadcastState } from "@/features/broadcasts/BroadcastState"
import { Details } from "@/features/broadcasts/Details"
import { DraftPage } from "@/features/broadcasts/DraftPage"
import { Enrolled } from "@/features/broadcasts/Enrolled"
import { PageTabs } from "@/features/broadcasts/PageTabs"
import { Recipients } from "@/features/broadcasts/Recipients"
import { Report } from "@/features/broadcasts/Report"
import { useItemText } from "@/features/broadcasts/reviewText"
import { SendingBanner } from "@/features/broadcasts/SendingBanner"
import { StatusNotice } from "@/features/broadcasts/StatusNotice"
import { TestForm } from "@/features/broadcasts/TestForm"
import { sentenceCase, useTriggerSentence } from "@/features/broadcasts/trigger"
import { useDeletion } from "@/features/broadcasts/useDeletion"
import { useDuplication } from "@/features/broadcasts/useDuplication"
import { Waiting } from "@/features/broadcasts/Waiting"
import { useScoped } from "@/features/broadcasts/useScoped"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { designLink } from "@/features/designs/designQueries"
import { useAddress } from "@/hooks/use-address"
import type { Broadcast } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"

type Tab = "report" | "waiting" | "sent" | "settings"

const TAB_KEYS: Record<Tab, string> = { report: "r", waiting: "w", sent: "d", settings: "b" }

function ResumeProblem({ b, error }: { b: Broadcast; error: unknown }) {
  const items = problemOf(error)?.items ?? []
  const { titles, problem } = useItemText(b, { ready: false, recipients: 0, items })
  if (items.length === 0) return <ErrorAlert error={error} />
  return (
    <Alert variant="destructive" role="alert">
      <AlertDescription>
        <p>
          <Trans>It cannot resume yet:</Trans>
        </p>
        <ul>
          {items.map((it) => (
            <li key={it.key}>
              <strong>{titles[it.key]}</strong> {problem(it)}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}

function Running({ b, onEdit }: { b: Broadcast; onEdit: () => void }) {
  const { t, i18n } = useLingui()
  const { navigate } = useRouter()
  const at = useScoped()
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const duplicate = useDuplication(b)
  const action = useBroadcastAction(b.id)
  const [confirm, confirmation] = useConfirm()
  const [askDelete, deletion] = useDeletion(b)
  const [testing, setTesting] = useState(false)
  const sentence = sentenceCase(useTriggerSentence(b), i18n.locale)
  const waiting = b.counts.waiting ?? 0
  const { name, design_id } = b
  const scheduled = b.state === "scheduled"
  const paused = b.state === "paused"
  const live = scheduled || paused || b.state === "active"
  const tabs: [Tab, string][] = [
    ["report", t`Report`],
    ...(canManage
      ? ([
          ["waiting", t`Waiting`],
          ["sent", t`Sent`],
        ] as [Tab, string][])
      : []),
    ...(scheduled ? ([["settings", t`Settings`]] as [Tab, string][]) : []),
  ]
  const asked = params.get("tab")
  const tab = scheduled ? "settings" : (tabs.find(([v]) => v === asked)?.[0] ?? "report")
  const open = (v: Tab) => set({ tab: v === "report" ? "" : v })
  const stop = () =>
    confirm({
      title: <Trans>Stop “{name}”?</Trans>,
      description: (
        <>
          <Plural
            value={waiting}
            _0="Nobody is waiting."
            one="# person is waiting and will not get it."
            other="# people are waiting and will not get it."
          />{" "}
          <Trans>
            Nobody new is counted, mail not sent yet is skipped, and it cannot start again. Mail that already went out
            stays sent.
          </Trans>
        </>
      ),
      confirm: <Trans>Stop</Trans>,
      run: () => action.mutate("cancel"),
    })
  const main: PageAction | null =
    !canManage || !live
      ? null
      : scheduled
        ? { id: "triggered-unschedule", label: t`Back to draft`, keys: "u", run: () => action.mutate("unschedule") }
        : paused
          ? { id: "triggered-pause", label: t`Resume`, keys: "p", run: () => action.mutate("resume") }
          : { id: "triggered-pause", label: t`Pause`, keys: "p", run: () => action.mutate("pause") }
  const rest: PageAction[][] = !canManage
    ? []
    : [
        [
          ...(live ? [{ id: "triggered-edit", label: t`Edit`, keys: "E", run: onEdit }] : []),
          ...(design_id
            ? [
                { id: "triggered-test", label: t`Send a test`, keys: "t", run: () => setTesting(true) },
                {
                  id: "triggered-design",
                  label: t`Open the design`,
                  keys: "o",
                  run: () => void navigate(at(designLink(design_id))),
                },
              ]
            : []),
          ...duplicate,
        ],
        live
          ? [{ id: "triggered-stop", label: t`Stop`, keys: "X", run: stop, destructive: true }]
          : [{ id: "triggered-delete", label: t`Delete`, run: askDelete, destructive: true }],
      ]
  usePageActions({
    title: t`Triggered e-mail`,
    actions: [
      ...(main ? [main] : []),
      ...rest.flat(),
      ...(scheduled
        ? []
        : tabs.map(([v, label]) => ({ id: `triggered-tab-${v}`, label, keys: TAB_KEYS[v], run: () => open(v) }))),
    ],
  })
  return (
    <Page
      title={name}
      back={<BackToList b={b} />}
      meta={
        <>
          <BroadcastState b={b} />
          <span dir="auto">{sentence}</span>
        </>
      }
      nav={!scheduled && <PageTabs label={t`Triggered e-mail`} value={tab} tabs={tabs} onChange={open} />}
      aside={<BroadcastAside b={b} all={!scheduled} />}
      actions={
        <>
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
          {canManage && live && (
            <Button variant={paused ? "outline" : "default"} title={`${t`Edit`} (E)`} onClick={onEdit}>
              <Trans>Edit</Trans>
            </Button>
          )}
          {rest.length > 0 && <ActionMenu keys groups={rest} />}
        </>
      }
    >
      <StatusNotice />
      {action.error && action.variables === "resume" ? (
        <ResumeProblem b={b} error={action.error} />
      ) : (
        <ErrorAlert error={action.error} />
      )}
      <SendingBanner b={b} />
      {tab === "report" && (
        <>
          <Report b={b} />
          <Enrolled b={b} />
        </>
      )}
      {tab === "waiting" && <Waiting b={b} />}
      {tab === "sent" && <Recipients b={b} />}
      {tab === "settings" && <Details b={b} without={ASIDE_KEYS} />}
      {testing && (
        <PanelDialog title={<Trans>Send a test</Trans>} onClose={() => setTesting(false)}>
          <TestForm b={b} onClose={() => setTesting(false)} />
        </PanelDialog>
      )}
      {confirmation}
      {deletion}
    </Page>
  )
}

export function TriggeredPage({ b }: { b: Broadcast }) {
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const live = ["scheduled", "active", "paused"].includes(b.state)
  const editing = live && canManage && params.get("edit") === "1"
  if (b.state === "draft") return <DraftPage key="draft" b={b} readOnly={!canManage} />
  if (editing) return <DraftPage key="edit" b={b} readOnly={false} onDone={() => set({ edit: "" })} />
  return <Running b={b} onEdit={() => set({ edit: "1" })} />
}
