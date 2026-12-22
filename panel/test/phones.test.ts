import assert from "node:assert/strict"
import { test } from "node:test"

import "./browser.ts"

const { ApiError } = await import("@/lib/api")
const { isMissingPhone, newestError, phonesGetPush, withoutPhone } = await import("@/features/settings/you/phones")

test("phones count for delivery unless the server says app push is off", () => {
  assert.equal(phonesGetPush(undefined), true)
  assert.equal(phonesGetPush({ member_apps: { api: 1, push: true } }), true)
  assert.equal(phonesGetPush({ member_apps: { api: 1, push: false } }), false)
  assert.equal(phonesGetPush({}), false)
})

test("a removed phone leaves the list without waiting for a refetch", () => {
  const phones = [{ id: "a" }, { id: "b" }] as Parameters<typeof withoutPhone>[0]
  assert.deepEqual(
    withoutPhone(phones, "a")?.map((p) => p.id),
    ["b"]
  )
  assert.equal(withoutPhone(undefined, "a"), undefined)
})

test("only a missing device counts as gone, not a server without app push", () => {
  assert.equal(isMissingPhone(new ApiError(404, { code: "not_found" })), true)
  assert.equal(isMissingPhone(new ApiError(404, { code: "push_disabled" })), false)
})

test("the newest failed action is the one reported", () => {
  const older = new Error("test")
  const newer = new Error("remove")
  assert.equal(
    newestError([
      { error: older, submittedAt: 1 },
      { error: newer, submittedAt: 2 },
      { error: null, submittedAt: 3 },
    ]),
    newer
  )
  assert.equal(newestError([{ error: null, submittedAt: 1 }]), undefined)
})
