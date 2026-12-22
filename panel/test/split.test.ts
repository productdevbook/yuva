import assert from "node:assert/strict"
import { test } from "node:test"

import { canSplit, canStartSplit } from "@/features/conversation/split"

const conversation = { kind: "conversation", spam: false }
const message = { kind: "message", author: { type: "contact" }, draft: false }

test("feedback, spam and trash are not split, and a personal mailbox only by its owner", () => {
  const can = (c: object, inbox?: object) => canSplit({ ...conversation, ...c } as never, inbox as never, "mb_1")
  assert.equal(can({}), true)
  assert.equal(can({}, { id: "ib_1" }), true)
  assert.equal(can({}, { owner_member_id: "mb_1" }), true)
  assert.equal(can({}, { owner_member_id: "mb_2" }), false)
  assert.equal(can({ kind: "feedback" }), false)
  assert.equal(can({ spam: true }), false)
  assert.equal(can({ trashed_at: "2026-12-01T10:00:00Z" }), false)
})

test("only a message the customer wrote and nobody removed starts a new conversation", () => {
  const can = (m: object) => canStartSplit({ ...message, ...m } as never)
  assert.equal(can({}), true)
  assert.equal(can({ author: { type: "member" } }), false)
  assert.equal(can({ kind: "note" }), false)
  assert.equal(can({ redacted_at: "2026-12-01T10:00:00Z" }), false)
})
