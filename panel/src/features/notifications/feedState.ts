import { plural } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { FRESH, type FeedItem } from "@/features/notifications/queries"
import { api, unwrap } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { keys } from "@/lib/keys"
import type { components } from "@/lib/schema.gen"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

type DoneBody = components["schemas"]["FeedDoneRequest"]
type SnoozeBody = Omit<components["schemas"]["FeedSnoozeRequest"], "ids">

const BATCH = 100

export function useFeedCounts() {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...keys.feed(ws), "counts"],
    queryFn: () => unwrap(api.GET("/v1/me/feed/counts")),
    refetchInterval: FRESH,
  })
}

const markDone = (body: DoneBody) => unwrap(api.POST("/v1/me/feed/done", { body }))
const snoozeFor = (ids: string[], body: SnoozeBody) =>
  unwrap(api.POST("/v1/me/feed/snooze", { body: { ids, ...body } }))

async function inBatches(ids: string[], run: (ids: string[]) => Promise<unknown>) {
  for (let n = 0; n < ids.length; n += BATCH) await run(ids.slice(n, n + BATCH))
}

function snoozeOf(item: FeedItem): SnoozeBody | null {
  if (item.snooze_until_reply) return { until_reply: true }
  if (item.snoozed_until && Date.parse(item.snoozed_until) > Date.now() + 120_000) return { until: item.snoozed_until }
  return null
}

async function restore(before: FeedItem[]) {
  const toInbox: string[] = []
  const toDone: string[] = []
  const toSnooze = new Map<string, { body: SnoozeBody; ids: string[] }>()
  for (const i of before) {
    const snooze = i.state === "snoozed" ? snoozeOf(i) : null
    if (i.state === "done") toDone.push(i.id)
    else if (!snooze) toInbox.push(i.id)
    else {
      const key = JSON.stringify(snooze)
      const group = toSnooze.get(key) ?? { body: snooze, ids: [] }
      group.ids.push(i.id)
      toSnooze.set(key, group)
    }
  }
  await inBatches(toInbox, async (ids) => {
    await markDone({ ids, done: true })
    await markDone({ ids, done: false })
  })
  await inBatches(toDone, (ids) => markDone({ ids, done: true }))
  for (const { body, ids } of toSnooze.values()) await inBatches(ids, (part) => snoozeFor(part, body))
}

export function useFeedChange() {
  const { t } = useLingui()
  const errorText = useErrorText()
  const { workspaceId: ws } = useSession()
  const qc = useQueryClient()
  const refresh = () => void qc.invalidateQueries({ queryKey: keys.feed(ws) })
  const run = async (items: FeedItem[], change: (ids: string[]) => Promise<unknown>, text: string) => {
    if (items.length === 0) return
    try {
      await inBatches(
        items.map((i) => i.id),
        change
      )
      toast(text, () =>
        restore(items)
          .catch((e: unknown) => toast(errorText(e)))
          .finally(refresh)
      )
    } catch (e) {
      toast(errorText(e))
    } finally {
      refresh()
    }
  }
  return {
    done: (items: FeedItem[]) =>
      run(
        items,
        (ids) => markDone({ ids, done: true }),
        plural(items.length, { one: "Marked done", other: "# marked done" })
      ),
    toInbox: (items: FeedItem[]) =>
      run(
        items,
        (ids) => markDone({ ids, done: false }),
        plural(items.length, { one: "Moved to the inbox", other: "# moved to the inbox" })
      ),
    snooze: (items: FeedItem[], at: Date, when: string) =>
      run(items, (ids) => snoozeFor(ids, { until: at.toISOString() }), t`Snoozed until ${when}`),
    untilReply: (items: FeedItem[]) =>
      run(items, (ids) => snoozeFor(ids, { until_reply: true }), t`Snoozed until the contact writes again`),
  }
}

export type FeedChange = ReturnType<typeof useFeedChange>
