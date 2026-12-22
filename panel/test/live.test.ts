import assert from "node:assert/strict"
import { test } from "node:test"

import type { ConversationListItem } from "@/lib/api"
import type { ConversationFilters } from "@/lib/keys"

import "./browser.ts"

const { QueryClient, QueryObserver } = await import("@tanstack/react-query")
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

test("saved questions of a conversation go with a redaction, a move or a deletion, and open lists are read again", async () => {
  const conversation_id = "cv_1"
  const fromIt = { id: "q1", question: "Refund for 4711?", message_id: "ms_2", conversation_id }
  const typed = { id: "q2", question: "How long?" }
  const elsewhere = { id: "q3", question: "Hello?", message_id: "ms_9", conversation_id: "cv_2" }
  const events = [
    { type: "message.redacted", data: { id: "ms_1", conversation_id, kind: "message" } },
    { type: "conversation.moved", data: { id: conversation_id, inbox_id: "ib_2", previous_inbox_id: "ib_1" } },
    { type: "conversation.deleted", data: { id: conversation_id, inbox_id: "ib_1", contact_id: "ct_1" } },
  ]
  for (const event of events) {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
    const open = keys.aiQuestions(ws, "ib_1")
    const closed = keys.aiQuestions(ws, "ib_2")
    const answers: ((questions: object[]) => void)[] = []
    const queryFn = () => new Promise<object[]>((resolve) => answers.push(resolve))
    qc.setQueryData(closed, [fromIt])
    const stop = new QueryObserver(qc, { queryKey: open, queryFn }).subscribe(() => {})
    answers[0]([fromIt, typed, elsewhere])
    await new Promise((done) => setTimeout(done))
    void qc.refetchQueries({ queryKey: open })
    assert.equal(answers.length, 2)

    applyEvent(qc, { ws, memberId: "mb_1" }, event as never)
    assert.deepEqual(qc.getQueryData(open), [typed, elsewhere], event.type)
    assert.equal(qc.getQueryData(closed), undefined)
    assert.equal(answers.length, 3)
    answers[1]([fromIt, typed, elsewhere])
    await new Promise((done) => setTimeout(done))
    assert.deepEqual(qc.getQueryData(open), [typed, elsewhere], event.type)
    answers[2]([typed])
    await new Promise((done) => setTimeout(done))
    assert.deepEqual(qc.getQueryData(open), [typed])
    stop()
    qc.clear()
  }
})
