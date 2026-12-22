import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { useListActions } from "@/features/inbox/memberState"
import { useBulkUpdateConversations, useCounts, useDeleteConversations } from "@/features/inbox/queries"
import { spamBulkDone } from "@/features/conversation/spamText"
import { useStar } from "@/features/inbox/star"
import type { Selection } from "@/hooks/use-selection"
import {
  api,
  unwrap,
  type ConversationBulkFailure,
  type ConversationBulkUpdate,
  type ConversationListItem,
  type Priority,
} from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useEnumText } from "@/lib/enums"
import { useErrorText } from "@/lib/errors"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { useAssignableMembers, useInboxes } from "@/lib/workspace"

type Change = Omit<ConversationBulkUpdate, "conversation_ids">

const BATCH = 100

function groupBack(rows: ConversationListItem[], backOf: (c: ConversationListItem) => Change) {
  const groups = new Map<string, { change: Change; ids: string[] }>()
  for (const c of rows) {
    const change = backOf(c)
    const key = JSON.stringify(change)
    const group = groups.get(key) ?? { change, ids: [] }
    group.ids.push(c.id)
    groups.set(key, group)
  }
  return [...groups.values()]
}

function statusOf(c: ConversationListItem): Change {
  if (c.status !== "snoozed") return { status: c.status }
  const later = c.snooze_until && Date.parse(c.snooze_until) > Date.now()
  return later ? { status: "snoozed", snooze_until: c.snooze_until } : { status: "open" }
}

export function useBulk(rows: ConversationListItem[], sel: Selection) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const enums = useEnumText()
  const me = useSession().membership.member_id
  const [confirm, dialog] = useConfirm()
  const [failures, setFailures] = useState<ConversationBulkFailure[]>([])
  const updater = useBulkUpdateConversations()
  const remover = useDeleteConversations()
  const star = useStar()
  const member = useListActions()
  const chosen = rows.filter((c) => sel.has(c.id))
  const fail = (e: unknown) => toast(errorText(e))

  const inboxIds = new Set(chosen.map((c) => c.inbox_id))
  const assignable = useAssignableMembers(inboxIds.size === 1 ? chosen[0]?.inbox_id : undefined)
  const inboxes = useInboxes().data ?? []
  const load = useCounts().data?.assignees ?? []
  const pool = assignable.filter((m) => m.online && m.availability !== "away")

  const send = async (ids: string[], change: Change) => {
    const done = new Set<string>()
    const failed: ConversationBulkFailure[] = []
    let spread = 0
    for (let at = 0; at < ids.length; at += BATCH) {
      try {
        const r = await updater.mutateAsync({ conversation_ids: ids.slice(at, at + BATCH), ...change })
        for (const c of r.updated) {
          done.add(c.id)
          spread += c.spam_spread ?? 0
        }
        failed.push(...r.failed)
      } catch (e) {
        fail(e)
        break
      }
    }
    return { done, failed, spread }
  }
  const finish = (
    before: ConversationListItem[],
    { done, failed, spread }: Awaited<ReturnType<typeof send>>,
    text: (n: number, spread: number) => string,
    back: (c: ConversationListItem) => Change
  ) => {
    if (failed.length > 0) setFailures(failed)
    if (done.size === 0) return
    if (failed.length > 0) sel.keep(failed.map((f) => f.id))
    else sel.stop()
    toast(text(done.size, spread), async () => {
      for (const g of groupBack(
        before.filter((c) => done.has(c.id)),
        back
      ))
        await send(g.ids, g.change)
    })
  }
  const change = async (
    targets: ConversationListItem[],
    to: Change,
    text: (n: number, spread: number) => string,
    back: (c: ConversationListItem) => Change
  ) => {
    if (targets.length === 0) return sel.stop()
    const ids = targets.map((c) => c.id)
    finish(targets, await send(ids, to), text, back)
  }

  const allMine = chosen.every((c) => c.assignee_id === me)
  const anyUnread = chosen.some((c) => c.unread)
  const allStarred = chosen.length > 0 && chosen.every((c) => c.starred)
  const allDone = chosen.length > 0 && chosen.every((c) => c.status === "closed")
  const assigneeOf = (c: ConversationListItem): Change => ({ assignee_id: c.assignee_id ?? null })

  return {
    chosen,
    dialog,
    failures,
    clearFailures: () => setFailures([]),
    busy: updater.isPending || remover.isPending,
    allMine,
    anyUnread,
    allStarred,
    allDone,
    canDistribute: pool.length > 0 && chosen.some((c) => !c.assignee_id),
    online: pool.length,
    assignable,
    load,
    allUnassigned: chosen.length > 0 && chosen.every((c) => !c.assignee_id),
    inboxes,
    move: (inboxId: string) => {
      const to = inboxes.find((i) => i.id === inboxId)?.name ?? ""
      return change(
        chosen.filter((c) => c.inbox_id !== inboxId),
        { inbox_id: inboxId },
        (n) => t`${n} moved to ${to}`,
        (c) => ({ inbox_id: c.inbox_id })
      )
    },
    assign: (id: string | null) =>
      change(
        chosen.filter((c) => (c.assignee_id ?? null) !== id),
        { assignee_id: id },
        (n) => (id ? t`${n} assigned` : t`${n} unassigned`),
        assigneeOf
      ),
    status: (status: "open" | "pending") =>
      change(
        chosen.filter((c) => c.status !== status),
        { status },
        (n) => (status === "open" ? t`${n} reopened` : t`${n} waiting for the customer`),
        statusOf
      ),
    done: () =>
      change(
        chosen.filter((c) => c.status !== "closed"),
        { status: "closed" },
        (n) => t`${n} closed`,
        statusOf
      ),
    reopen: () => change(chosen, { status: "open" }, (n) => t`${n} reopened`, statusOf),
    snooze: (at: Date, when: string) =>
      change(
        chosen,
        { status: "snoozed", snooze_until: at.toISOString() },
        (n) => t`${n} snoozed, back ${when}`,
        statusOf
      ),
    assignToMe: () =>
      change(
        chosen.filter((c) => c.assignee_id !== me),
        { assignee_id: me },
        (n) => t`${n} assigned to you`,
        assigneeOf
      ),
    distribute: async () => {
      const targets = chosen.filter((c) => !c.assignee_id)
      const running = new Map(pool.map((m) => [m.id, load.find((a) => a.id === m.id)?.count ?? 0]))
      const plan = new Map<string, string[]>()
      for (const c of targets) {
        const [id, n] = [...running].reduce((a, b) => (b[1] < a[1] ? b : a))
        running.set(id, n + 1)
        plan.set(id, [...(plan.get(id) ?? []), c.id])
      }
      const all = { done: new Set<string>(), failed: [] as ConversationBulkFailure[], spread: 0 }
      for (const [assignee_id, ids] of plan) {
        const r = await send(ids, { assignee_id })
        for (const id of r.done) all.done.add(id)
        all.failed.push(...r.failed)
      }
      finish(targets, all, (n) => t`${n} distributed`, assigneeOf)
    },
    label: (id: string) => {
      const every = chosen.every((c) => c.labels.includes(id))
      const toggle = (add: boolean): Change => (add ? { add_labels: [id] } : { remove_labels: [id] })
      return change(
        chosen.filter((c) => c.labels.includes(id) === every),
        toggle(!every),
        () => t`Labels changed`,
        () => toggle(every)
      )
    },
    priority: (priority: Priority) => {
      const level = enums.priority[priority]
      return change(
        chosen.filter((c) => c.priority !== priority),
        { priority },
        () => t`Priority set to ${level}`,
        (c) => ({ priority: c.priority })
      )
    },
    team: (id: string | null) =>
      change(
        chosen.filter((c) => (c.team_id ?? null) !== id),
        { team_id: id },
        () => t`Team changed`,
        (c) => ({ team_id: c.team_id ?? null })
      ),
    read: () => {
      const ids = chosen.filter((c) => !!c.unread === anyUnread).map((c) => c.id)
      const n = ids.length
      const mark = (read: boolean) => ids.forEach((id) => (read ? member.markRead(id) : member.markUnread(id)))
      mark(anyUnread)
      toast(anyUnread ? t`${n} marked as read` : t`${n} marked as unread`, () => mark(!anyUnread))
      sel.stop()
    },
    star: () => {
      star(
        chosen.filter((c) => !!c.starred === allStarred).map((c) => c.id),
        !allStarred
      )
      sel.stop()
    },
    spam: (spam: boolean) =>
      change(
        chosen,
        { spam },
        (n, spread) => spamBulkDone(spam, n, spread),
        () => ({ spam: !spam })
      ),
    block: async () => {
      try {
        for (const contactId of new Set(chosen.map((c) => c.contact_id)))
          await unwrap(
            api.PATCH("/v1/contacts/{contactId}", { params: { path: { contactId } }, body: { blocked: true } })
          )
        toast(t`Blocked`)
        sel.stop()
      } catch (e) {
        fail(e)
      }
    },
    restore: () =>
      change(
        chosen,
        { trashed: false },
        (n) => t`${n} restored`,
        () => ({ trashed: true })
      ),
    trash: () =>
      confirm({
        title: <Trans>Move {chosen.length} to the Trash?</Trans>,
        description: (
          <Trans>
            They disappear for your team and for the customers. You can restore them from the Trash for 30 days, then
            they are deleted for good with their messages and files.
          </Trans>
        ),
        confirm: <Trans>Move to the Trash</Trans>,
        run: () =>
          change(
            chosen,
            { trashed: true },
            (n) => t`${n} moved to the Trash`,
            () => ({ trashed: false })
          ),
      }),
    deleteForever: () => {
      const n = chosen.length
      confirm({
        title: <Trans>Delete the selected conversations ({n}) for good?</Trans>,
        description: (
          <Trans>
            They are deleted at once with their messages and files. This cannot be undone, and nobody can restore them.
          </Trans>
        ),
        confirm: <Trans>Delete for good</Trans>,
        run: () =>
          remover.mutate(
            chosen.map((c) => c.id),
            {
              onSuccess: ({ deleted, failed }) => {
                if (failed.length > 0) setFailures(failed)
                toast(t`${deleted} deleted`)
                sel.stop()
              },
              onError: fail,
            }
          ),
      })
    },
  }
}

export type Bulk = ReturnType<typeof useBulk>
