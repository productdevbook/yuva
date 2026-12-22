import assert from "node:assert/strict"
import { test } from "node:test"

import "./browser.ts"

const { exportDatesValid, exportDownloadUrl, exportInput } = await import("@/features/settings/workspace/exports")

const form = { format: "json", inboxId: "", from: "", to: "", notes: false } as const

test("an export without filters sends none, and the last day counts whole", () => {
  assert.deepEqual(exportInput(form), { format: "json", include_notes: false })
  assert.deepEqual(
    exportInput({
      format: "csv",
      inboxId: "ib_1",
      contactId: "ct_1",
      from: "2026-12-01",
      to: "2026-12-01",
      notes: true,
    }),
    {
      format: "csv",
      include_notes: true,
      inbox_id: "ib_1",
      contact_id: "ct_1",
      since: new Date(2026, 11, 1).toISOString(),
      until: new Date(2026, 11, 2).toISOString(),
    }
  )
})

test("the start may not be after the end", () => {
  assert.equal(exportDatesValid({ from: "2026-12-02", to: "2026-12-01" }), false)
  assert.equal(exportDatesValid({ from: "2026-12-01", to: "2026-12-01" }), true)
  assert.equal(exportDatesValid({ from: "2026-12-02", to: "" }), true)
})

test("a download link names the workspace, as a link carries no header", () => {
  assert.equal(exportDownloadUrl("ex_1", "ws_1"), "/v1/conversation-exports/ex_1/download?workspace_id=ws_1")
})
