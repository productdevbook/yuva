import assert from "node:assert/strict"
import { test } from "node:test"

import { copiedOnReply, leftOut } from "../src/features/conversation/recipients.ts"
import type { ConversationParticipant, Message } from "../src/lib/api.ts"

const at = "2026-12-01T10:00:00Z"
const person = (
  email: string,
  status: ConversationParticipant["status"],
  role: ConversationParticipant["role"] = "cc"
) => ({ email, status, role, created_at: at })
const people = [
  person("colleague@example.com", "active"),
  person("attacker@example.net", "suggested"),
  person("partner@example.org", "active", "forwarded"),
]
const contact = { emails: ["Customer@example.com"] }
const isOwn = (a: string) => a === "support@example.com"
const mail = (imported_at?: string) =>
  ({
    direction: "in",
    imported_at,
    email: {
      from: "customer@example.com",
      to: ["support@example.com"],
      cc: ["colleague@example.com", "Attacker@example.net", "old@example.com"],
    },
  }) as Message

test("a reply to all copies only active participants", () => {
  assert.deepEqual(copiedOnReply(people), ["colleague@example.com"])
})

test("a suggested address is offered, not copied, until it is added", () => {
  const cc = copiedOnReply(people)
  assert.deepEqual(leftOut(people, mail(), contact, isOwn, cc), ["attacker@example.net"])
  assert.deepEqual(leftOut(people, mail(), contact, isOwn, [...cc, "attacker@example.net"]), [])
})

test("addresses named only in imported mail are offered, not copied", () => {
  const cc = copiedOnReply(people)
  assert.deepEqual(leftOut(people, mail(at), contact, isOwn, cc), ["attacker@example.net", "old@example.com"])
})
