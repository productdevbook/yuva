import assert from "node:assert/strict"
import { test } from "node:test"

import { takeFiles, takeSavedFiles } from "../src/features/conversation/composer/files.ts"
import { messageForm } from "../src/features/conversation/messageForm.ts"

const saved = (id: string) => ({ id, filename: `${id}.pdf`, content_type: "application/pdf", size_bytes: 10 })
const local = (n: number) => Array.from({ length: n }, (_, i) => new File(["x"], `${i}.txt`, { type: "text/plain" }))

test("a reply inserted twice adds its files once", () => {
  const now = { files: [], savedFiles: [saved("a")] }
  assert.deepEqual(takeSavedFiles(now, [saved("a"), saved("b")]), {
    savedFiles: [saved("a"), saved("b")],
    leftOut: 0,
  })
})

test("uploaded and saved files share the limit of ten", () => {
  const now = { files: local(8), savedFiles: [saved("a")] }
  const taken = takeSavedFiles(now, [saved("b"), saved("c")])
  assert.deepEqual(
    taken.savedFiles.map((f) => f.id),
    ["a", "b"]
  )
  assert.equal(taken.leftOut, 1)
  assert.equal(takeFiles(local(3), local(9), 2).files.length, 8)
})

test("saved file ids go once each beside uploaded files", () => {
  const form = messageForm({ kind: "message", body: "Hi", saved_file_ids: ["a", "b"] }, local(1))
  assert.deepEqual(form.getAll("saved_file_ids"), ["a", "b"])
})
