import assert from "node:assert/strict"
import { test } from "node:test"

import type { ConversationListItem } from "@/lib/api"
import type { ConversationFilters } from "@/lib/keys"

import "./browser.ts"

const { QueryClient } = await import("@tanstack/react-query")
const { keys } = await import("@/lib/keys")
const { applyEvent } = await import("@/lib/live")

const ws = "ws_1"

const item = (id: string, number: number, priority: string, at: string) =>
  ({
    id,
    number,
    inbox_id: "ib_1",
    contact_id: "ct_1",
    kind: "conversation",
    status: "open",
    priority,
    spam: false,
    labels: [],
    last_activity_at: at,
    updated_at: at,
  }) as unknown as ConversationListItem

const urgent = item("cv_1", 1, "urgent", "2026-12-01T10:00:00Z")
const high = item("cv_2", 2, "high", "2026-12-01T11:00:00Z")
const low = item("cv_3", 3, "low", "2026-12-01T12:00:00Z")

function afterUpdate(filters: ConversationFilters, listed: ConversationListItem[], changed: ConversationListItem) {
  const qc = new QueryClient()
  const put = (f: ConversationFilters, items: ConversationListItem[]) =>
    qc.setQueryData(keys.conversations(ws, f), { pages: [{ items }], pageParams: [undefined] })
  put({}, [low, high, urgent])
  put(filters, listed)
  applyEvent(qc, { ws, memberId: "mb_1" }, { type: "conversation.updated", data: changed })
  const state = (f: ConversationFilters) => {
    const query = qc.getQueryState<{ pages: { items: ConversationListItem[] }[] }>(keys.conversations(ws, f))
    return { ids: query?.data?.pages[0].items.map((x) => x.id), stale: query?.isInvalidated }
  }
  const result = { all: state({}), filtered: state(filters) }
  qc.clear()
  return result
}

const later = "2026-12-01T13:00:00Z"

test("a list by priority is read again instead of ordered by activity", () => {
  const changed = { ...urgent, last_activity_at: later, updated_at: later }
  const { all, filtered } = afterUpdate({ sort: "priority" }, [urgent, high, low], changed)
  assert.deepEqual(all, { ids: ["cv_1", "cv_3", "cv_2"], stale: false })
  assert.deepEqual(filtered, { ids: ["cv_1", "cv_2", "cv_3"], stale: true })
})

test("a conversation of another priority or number is not put into a filtered list", () => {
  const changed = { ...low, last_activity_at: later, updated_at: later }
  for (const [filters, listed] of [
    [{ priority: ["urgent", "high"] }, [high, urgent]],
    [{ number: 1 }, [urgent]],
  ] as [ConversationFilters, ConversationListItem[]][]) {
    const { filtered } = afterUpdate(filters, listed, changed)
    assert.deepEqual(filtered, { ids: listed.map((x) => x.id), stale: true })
  }
})
