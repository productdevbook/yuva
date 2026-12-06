import assert from "node:assert/strict"
import { test } from "node:test"

import { messageForm } from "../src/features/conversation/messageForm.ts"

const file = new File(["hello"], "note.txt", { type: "text/plain" })

test("fields that are not set stay out of a reply with files", () => {
  const form = messageForm(
    // oxlint-disable-next-line unicorn/no-thenable -- the API names this field `then`
    { kind: "message", body: "Hi", macro_id: undefined, cc: undefined, then: undefined },
    [file]
  )
  assert.deepEqual([...form.keys()], ["kind", "body", "files"])
  assert.equal((form.get("files") as File).name, "note.txt")
})

test("the change sent with a reply goes as JSON", () => {
  // oxlint-disable-next-line unicorn/no-thenable -- the API names this field `then`
  const form = messageForm({ kind: "message", body: "Hi", then: { status: "pending" } }, [file])
  assert.deepEqual(JSON.parse(String(form.get("then"))), { status: "pending" })
})

test("an empty cc is sent, so nobody is copied", () => {
  const form = messageForm({ kind: "message", body: "Hi", cc: [], bcc: ["a@example.com", "b@example.com"] }, [file])
  assert.deepEqual(form.getAll("cc"), [""])
  assert.deepEqual(form.getAll("bcc"), ["a@example.com", "b@example.com"])
})
