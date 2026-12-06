import { Trans, useLingui } from "@lingui/react/macro"
import { lazy, Suspense, useState } from "react"

import { Dot, toast } from "@/components/common"
import { BulkBar, type BulkAction } from "@/components/common/BulkBar"
import { useConfirm } from "@/components/common/ConfirmDialog"
import { keyLabel, SHORTCUTS } from "@/components/common/shortcuts"
import { useErrorText } from "@/components/common/text"
import { useSnoozeTimes } from "@/features/conversation/snooze"
import { useTrashTools } from "@/features/conversation/TrashBulk"
import { useListActions } from "@/features/inbox/memberState"
import { useBulkTeam, useBulkUpdateConversations, useCounts } from "@/features/inbox/queries"
import { useStar } from "@/features/mail/queries"
import type { Selection } from "@/hooks/use-selection"
import { useHotkeys } from "@/hooks/use-hotkeys"
import {
  api,
  unwrap,
  type ConversationBulkFailure,
  type ConversationListItem,
  type ConversationStatus,
} from "@/lib/api"
import { useSession } from "@/lib/session"
import { useAssignableMembers, useLabels, useTeams } from "@/lib/workspace"

const LinkIncidentDialog = lazy(() =>
  import("@/features/status/LinkIncidentDialog").then((m) => ({ default: m.LinkIncidentDialog }))
)
const BulkFailuresDialog = lazy(() =>
  import("@/features/fields/BulkFailures").then((m) => ({ default: m.BulkFailuresDialog }))
)

type Settled = { updated: { id: string }[]; failed: unknown[] }

function statusGroups(prev: ConversationListItem[]) {
  const groups = new Map<string, { status: ConversationStatus; until?: string; ids: string[] }>()
  for (const c of prev) {
    const until =
      c.status === "snoozed" && c.snooze_until && Date.parse(c.snooze_until) > Date.now() ? c.snooze_until : undefined
    const status: ConversationStatus = c.status === "snoozed" && !until ? "open" : c.status
    const key = `${status}|${until ?? ""}`
    const g = groups.get(key) ?? { status, until, ids: [] }
    g.ids.push(c.id)
    groups.set(key, g)
  }
  return groups.values()
}

export function InboxBulk({
  rows,
  sel,
  place,
  active,
}: {
  rows: ConversationListItem[]
  sel: Selection
  place: "list" | "done" | "spam" | "trash"
  active: boolean
}) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const { canManage, membership } = useSession()
  const [confirm, confirmDialog] = useConfirm()
  const [linking, setLinking] = useState(false)
  const [snoozing, setSnoozing] = useState(false)
  const star = useStar()
  const failed = (e: unknown) => toast(errorText(e))
  const inTrash = place === "trash"
  const inSpam = place === "spam"
  const done = place === "done"
  const chosenRows = rows.filter((c) => sel.has(c.id))
  const chosen = chosenRows.map((c) => c.id)
  const none = chosen.length === 0
  const bulk = useBulkUpdateConversations()
  const memberActions = useListActions()
  const times = useSnoozeTimes()
  const restoreStatus = (prev: ConversationListItem[]) => {
    for (const g of statusGroups(prev))
      bulk.mutate({ conversation_ids: g.ids, status: g.status, snooze_until: g.until }, { onError: failed })
  }
  const [failures, setFailures] = useState<ConversationBulkFailure[]>([])
  const changeStatus = (
    prev: ConversationListItem[],
    change: { status: ConversationStatus; snooze_until?: string },
    done: (n: number) => string
  ) => {
    if (prev.length === 0) return
    bulk.mutate(
      { conversation_ids: prev.map((c) => c.id), ...change },
      {
        onSuccess: (r) => {
          const ids = new Set(r.updated.map((c) => c.id))
          if (ids.size > 0) toast(done(ids.size), () => restoreStatus(prev.filter((c) => ids.has(c.id))))
          if (r.failed.length > 0) setFailures(r.failed)
          sel.stop()
        },
        onError: failed,
      }
    )
  }
  const closeChosen = () =>
    changeStatus(
      chosenRows.filter((c) => c.status !== "closed").slice(0, 100),
      { status: "closed" },
      (n) => t`${n} closed`
    )
  const reopenChosen = () =>
    changeStatus(
      chosenRows.filter((c) => c.status !== "open").slice(0, 100),
      { status: "open" },
      (n) => t`${Number(n)} reopened`
    )
  const snoozeChosen = (at: Date, when: string) =>
    changeStatus(
      chosenRows.slice(0, 100),
      { status: "snoozed", snooze_until: at.toISOString() },
      (n) => t`${n} snoozed, back ${when}`
    )
  const me = membership.member_id
  const allMine = chosenRows.length > 0 && chosenRows.every((c) => c.assignee_id === me)
  const assignBack = (prev: ConversationListItem[], ids: Set<string>) => () => {
    const back = new Map<string | null, string[]>()
    for (const c of prev.filter((x) => ids.has(x.id))) {
      const key = c.assignee_id ?? null
      back.set(key, [...(back.get(key) ?? []), c.id])
    }
    for (const [assignee, list] of back)
      bulk.mutate({ conversation_ids: list, assignee_id: assignee }, { onError: failed })
  }
  const assignChosen = () => {
    const prev = chosenRows.filter((c) => c.assignee_id !== me).slice(0, 100)
    if (prev.length === 0) return
    bulk.mutate(
      { conversation_ids: prev.map((c) => c.id), assignee_id: me },
      {
        onSuccess: (r) => {
          const ids = new Set(r.updated.map((c) => c.id))
          const n = ids.size
          if (n > 0) toast(t`${n} assigned to you`, assignBack(prev, ids))
          if (r.failed.length > 0) setFailures(r.failed)
          sel.stop()
        },
        onError: failed,
      }
    )
  }
  const oneInbox = new Set(chosenRows.map((c) => c.inbox_id)).size === 1 ? chosenRows[0]?.inbox_id : undefined
  const assignable = useAssignableMembers(oneInbox)
  const load = new Map((useCounts().data?.assignees ?? []).map((a) => [a.id, a.count]))
  const pool = assignable.filter((m) => m.online && m.availability !== "away")
  const distributeChosen = async () => {
    const prev = chosenRows.filter((c) => !c.assignee_id).slice(0, 100)
    if (prev.length === 0 || pool.length === 0) return
    const running = new Map(pool.map((m) => [m.id, load.get(m.id) ?? 0]))
    const plan = new Map<string, string[]>()
    for (const c of prev) {
      const [id] = [...running.entries()].sort((a, b) => a[1] - b[1])[0]
      running.set(id, (running.get(id) ?? 0) + 1)
      plan.set(id, [...(plan.get(id) ?? []), c.id])
    }
    const ids = new Set<string>()
    const fails: ConversationBulkFailure[] = []
    try {
      for (const [assignee, list] of plan) {
        const r = await bulk.mutateAsync({ conversation_ids: list, assignee_id: assignee })
        for (const c of r.updated) ids.add(c.id)
        fails.push(...r.failed)
      }
    } catch (e) {
      failed(e)
    }
    const n = ids.size
    if (n > 0) toast(t`${n} distributed`, assignBack(prev, ids))
    if (fails.length > 0) setFailures(fails)
    sel.stop()
  }
  const allStarred = chosenRows.length > 0 && chosenRows.every((c) => c.starred)
  const starChosen = () => {
    star(
      chosenRows.filter((c) => !!c.starred === allStarred).map((c) => c.id),
      !allStarred
    )
    sel.stop()
  }
  const anyUnread = chosenRows.some((c) => c.unread)
  const readChosen = () => {
    const ids = chosenRows.filter((c) => c.unread === anyUnread).map((c) => c.id)
    const n = ids.length
    if (n === 0) return
    for (const id of ids) {
      if (anyUnread) memberActions.markRead(id)
      else memberActions.markUnread(id)
    }
    const undo = () => {
      for (const id of ids) {
        if (anyUnread) memberActions.markUnread(id)
        else memberActions.markRead(id)
      }
    }
    toast(anyUnread ? t`${n} marked as read` : t`${n} marked as unread`, undo)
    sel.stop()
  }
  const settle = (r: Settled, done: string, undo: (ids: string[]) => void) => {
    const ids = r.updated.map((c) => c.id)
    const refused = r.failed.length
    toast(refused > 0 ? t`${refused} could not be changed` : done, ids.length > 0 ? () => undo(ids) : undefined)
    if (ids.length > 0) sel.stop()
  }
  const labelChosen = (labelIdToToggle: string) => {
    const every = chosenRows.every((c) => c.labels.includes(labelIdToToggle))
    const targets = chosenRows.filter((c) => c.labels.includes(labelIdToToggle) === every).map((c) => c.id)
    const body = (add: boolean) => (add ? { add_labels: [labelIdToToggle] } : { remove_labels: [labelIdToToggle] })
    bulk.mutate(
      { conversation_ids: targets.slice(0, 100), ...body(!every) },
      {
        onSuccess: (r) =>
          settle(r, t`Labels changed`, (ids) =>
            bulk.mutate({ conversation_ids: ids, ...body(every) }, { onError: failed })
          ),
        onError: failed,
      }
    )
  }
  const allLabels = useLabels().data ?? []
  const allTeams = useTeams().data ?? []
  const bulkTeam = useBulkTeam()
  const teamsForAll = allTeams.filter((team) => chosenRows.every((c) => team.inbox_ids.includes(c.inbox_id)))
  const teamChosen = (id: string | null) =>
    bulkTeam.mutate(
      { ids: chosen.slice(0, 100), teamId: id },
      {
        onSuccess: () => {
          toast(t`Team changed`)
          sel.stop()
        },
        onError: failed,
      }
    )
  const trashTools = useTrashTools()
  const setTrashed = async (ids: string[], trashed: boolean) => {
    const all: Settled = { updated: [], failed: [] }
    for (let at = 0; at < ids.length; at += 100) {
      try {
        const r = await bulk.mutateAsync({ conversation_ids: ids.slice(at, at + 100), trashed })
        all.updated.push(...r.updated)
        all.failed.push(...r.failed)
      } catch (e) {
        if (all.updated.length === 0) {
          failed(e)
          return undefined
        }
        all.failed.push(...ids.slice(at))
        break
      }
    }
    return all
  }
  const trashChosen = () => {
    const ids = [...chosen]
    if (ids.length === 0) return
    confirm({
      title: <Trans>Move {ids.length} to the Trash?</Trans>,
      description: (
        <Trans>
          They disappear for your team and for the customers. You can restore them from the Trash for 30 days, then they
          are deleted for good with their messages and files.
        </Trans>
      ),
      confirm: <Trans>Move to the Trash</Trans>,
      run: () =>
        void setTrashed(ids, true).then(
          (r) => r && settle(r, t`${r.updated.length} moved to the Trash`, (done) => void setTrashed(done, false))
        ),
    })
  }
  const restoreChosen = () => {
    const ids = [...chosen]
    if (ids.length === 0) return
    void setTrashed(ids, false).then(
      (r) => r && settle(r, t`${r.updated.length} restored`, (done) => void setTrashed(done, true))
    )
  }
  const setSpam = (ids: string[], spam: boolean) =>
    bulk.mutate(
      { conversation_ids: ids.slice(0, 100), spam },
      {
        onSuccess: (r) =>
          settle(r, spam ? t`${r.updated.length} marked as spam` : t`${r.updated.length} marked as not spam`, (done) =>
            bulk.mutate({ conversation_ids: done, spam: !spam }, { onError: failed })
          ),
        onError: failed,
      }
    )
  const notSpamChosen = () => chosen.length > 0 && setSpam([...chosen], false)
  const blockChosen = async () => {
    const ids = [...new Set(chosenRows.map((c) => c.contact_id))]
    if (ids.length === 0) return
    try {
      for (const contactId of ids)
        await unwrap(
          api.PATCH("/v1/contacts/{contactId}", { params: { path: { contactId } }, body: { blocked: true } })
        )
      toast(t`Blocked`)
      sel.stop()
    } catch (e) {
      failed(e)
    }
  }
  const spamChosen = () => chosen.length > 0 && setSpam([...chosen], true)
  const deleteChosen = () =>
    trashTools.deleteForever([...chosen], (id) => chosenRows.find((c) => c.id === id)?.subject || id, sel.stop)
  useHotkeys(
    {
      [SHORTCUTS.linkSelected]: () => setLinking(true),
      ...(inTrash || inSpam
        ? {}
        : {
            [SHORTCUTS.close]: done ? reopenChosen : closeChosen,
            [SHORTCUTS.snooze]: () => setSnoozing(true),
            [SHORTCUTS.unread]: readChosen,
            [SHORTCUTS.hand]: assignChosen,
            [SHORTCUTS.spam]: spamChosen,
          }),
      ...(inSpam ? { [SHORTCUTS.spam]: notSpamChosen } : {}),
      ...(canManage && !inTrash ? { [SHORTCUTS.trash]: trashChosen } : {}),
      ...(canManage && inTrash ? { [SHORTCUTS.restore]: restoreChosen, [SHORTCUTS.deleteForever]: deleteChosen } : {}),
    },
    active && !none
  )
  const busy = bulk.isPending || bulkTeam.isPending
  const snoozeItems = times.map((o) => ({
    key: o.label,
    label: o.label,
    detail: o.detail,
    onClick: () => snoozeChosen(o.at, o.when),
  }))
  const bulkActions: BulkAction[] = inTrash
    ? [
        {
          key: "restore",
          label: <Trans>Restore</Trans>,
          disabled: none || busy,
          onClick: restoreChosen,
          title: t`Restore (${SHORTCUTS.restore})`,
          testId: "restore-selected",
        },
        ...(canManage
          ? [
              {
                key: "delete-forever",
                label: <Trans>Delete forever</Trans>,
                bad: true,
                disabled: none || trashTools.pending,
                onClick: deleteChosen,
                title: t`Delete for good (${SHORTCUTS.deleteForever})`,
                testId: "delete-forever-selected",
              },
            ]
          : []),
      ]
    : inSpam
      ? [
          {
            key: "not-spam",
            label: <Trans>Not spam</Trans>,
            disabled: none || busy,
            onClick: notSpamChosen,
            title: t`Not spam (${SHORTCUTS.spam})`,
            testId: "not-spam-selected",
          },
          {
            key: "close",
            label: <Trans>Done</Trans>,
            disabled: none || busy,
            onClick: closeChosen,
            testId: "close-selected",
          },
          {
            key: "block",
            label: <Trans>Block contact</Trans>,
            disabled: none || busy,
            onClick: () => void blockChosen(),
            testId: "block-selected",
          },
          ...(canManage
            ? [
                {
                  key: "trash",
                  label: <Trans>Move to the Trash</Trans>,
                  bad: true,
                  disabled: none || busy,
                  onClick: trashChosen,
                  title: t`Move to the Trash (${SHORTCUTS.trash})`,
                  testId: "trash-selected",
                },
              ]
            : []),
        ]
      : [
          done
            ? {
                key: "reopen",
                label: <Trans>Reopen</Trans>,
                disabled: none || busy,
                onClick: reopenChosen,
                title: t`Reopen (E)`,
                testId: "reopen-selected",
              }
            : {
                key: "close",
                label: <Trans>Done</Trans>,
                disabled: none || busy,
                onClick: closeChosen,
                title: `${t`Done`} (${SHORTCUTS.close})`,
                testId: "close-selected",
              },
          ...(assignable.length > 1 && chosenRows.some((c) => !c.assignee_id)
            ? [
                {
                  key: "distribute",
                  label: <Trans>Distribute</Trans>,
                  menu: true,
                  disabled: none || busy || pool.length === 0,
                  onClick: () => void distributeChosen(),
                  title:
                    pool.length === 0 ? t`Nobody who can take them is online` : t`Spread among the online teammates`,
                  testId: "distribute-selected",
                },
              ]
            : []),
          {
            key: "assign",
            label: <Trans>Assign to me</Trans>,
            menu: true,
            disabled: none || busy || allMine,
            onClick: assignChosen,
            title: t`Assign to me (${SHORTCUTS.hand})`,
            testId: "assign-selected",
          },
          {
            key: "snooze",
            label: <Trans>Snooze</Trans>,
            disabled: none || busy,
            heading: <Trans>When should they come back?</Trans>,
            items: snoozeItems,
            open: snoozing,
            onOpenChange: setSnoozing,
            testId: "snooze-selected",
          },
          {
            key: "label",
            label: <Trans>Label</Trans>,
            disabled: none || busy,
            empty: <Trans>No labels yet. Add them in settings.</Trans>,
            items: allLabels.map((l) => ({
              key: l.id,
              label: (
                <>
                  <Dot color={l.color} />
                  {l.name}
                </>
              ),
              checked: chosenRows.length > 0 && chosenRows.every((c) => c.labels.includes(l.id)),
              onClick: () => labelChosen(l.id),
            })),
            testId: "label-selected",
          },
          {
            key: "read",
            label: anyUnread || none ? <Trans>Mark as read</Trans> : <Trans>Mark as unread</Trans>,
            menu: true,
            onClick: readChosen,
            shortcut: SHORTCUTS.unread,
            testId: "read-selected",
          },
          {
            key: "star",
            label: allStarred ? <Trans>Remove the star</Trans> : <Trans>Star</Trans>,
            menu: true,
            onClick: starChosen,
            testId: "star-selected",
          },
          {
            key: "spam",
            label: <Trans>Mark as spam</Trans>,
            menu: true,
            disabled: busy,
            onClick: spamChosen,
            shortcut: SHORTCUTS.spam,
            testId: "spam-selected",
          },
          ...(allTeams.length > 0
            ? [
                {
                  key: "team",
                  label: <Trans>Team</Trans>,
                  menu: true,
                  disabled: bulkTeam.isPending,
                  empty: <Trans>No team covers all the selected inboxes.</Trans>,
                  items: [
                    ...teamsForAll.map((team) => ({
                      key: team.id,
                      label: team.name,
                      onClick: () => teamChosen(team.id),
                    })),
                    ...(teamsForAll.length > 0
                      ? [{ key: "none", label: <Trans>Remove the team</Trans>, onClick: () => teamChosen(null) }]
                      : []),
                  ],
                  testId: "team-selected",
                },
              ]
            : []),
          {
            key: "link",
            label: <Trans>Link to an incident</Trans>,
            menu: true,
            onClick: () => setLinking(true),
            shortcut: keyLabel(SHORTCUTS.linkSelected).join(""),
            testId: "link-selected",
          },
          ...(canManage
            ? [
                {
                  key: "trash",
                  label: <Trans>Delete</Trans>,
                  bad: true,
                  menu: true,
                  disabled: bulk.isPending,
                  onClick: trashChosen,
                  shortcut: SHORTCUTS.trash,
                  testId: "trash-selected",
                },
              ]
            : []),
        ]

  return (
    <>
      <BulkBar selection={sel} busy={busy} placement="dock" actions={bulkActions} />
      {trashTools.dialogs}
      {confirmDialog}
      <Suspense fallback={null}>
        {failures.length > 0 && <BulkFailuresDialog failures={failures} rows={rows} onClose={() => setFailures([])} />}
        {linking && <LinkIncidentDialog conversationIds={chosen} onClose={() => setLinking(false)} onDone={sel.stop} />}
      </Suspense>
    </>
  )
}
