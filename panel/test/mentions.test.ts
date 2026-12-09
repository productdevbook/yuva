import assert from "node:assert/strict"
import { test } from "node:test"

import { expandMentions } from "../src/features/conversation/composer/mentions.ts"

const teams = [
  { handle: "billing", member_ids: ["ana", "me", "ben", "agent"] },
  { handle: "night", member_ids: ["agent"] },
  { member_ids: ["ana"] },
]
const visible = new Set(["ana", "me", "ben", "cem"])
const run = (body: string, picked = [] as { id: string; label: string }[]) =>
  expandMentions({ body, picked, teams, visible, me: "me" })

test("a team handle becomes its members who see the inbox, without the sender", () => {
  assert.deepEqual(run("@billing please check").ids, ["ana", "ben"])
})

test("the handle matches case-insensitively and only whole", () => {
  assert.deepEqual(run("Hey @Billing.").ids, ["ana", "ben"])
  assert.deepEqual(run("@billings and mail@billing").ids, [])
})

test("members mentioned on their own stay, once, and unmentioned picks drop", () => {
  const picked = [
    { id: "ben", label: "Ben Kaya" },
    { id: "cem", label: "Cem Ak" },
    { id: "ana", label: "Ana Su" },
  ]
  assert.deepEqual(run("@Ben Kaya and @billing, cc @Cem Ak", picked).ids, ["ben", "cem", "ana"])
})

test("a team nobody in the inbox is part of sends no ids and is reported", () => {
  const r = run("@night @billing @NIGHT")
  assert.deepEqual(r.ids, ["ana", "ben"])
  assert.deepEqual(r.empty, ["night"])
  assert.equal(r.teams, true)
})

test("plain text has no team part", () => {
  assert.deepEqual(run("no mentions here"), { ids: [], teams: false, empty: [] })
})
