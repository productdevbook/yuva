import assert from "node:assert/strict"
import { test } from "node:test"

import { settled } from "./settled.ts"

function page(requests: { at: number; took: number }[]) {
  let clock = 0
  return {
    now: () => clock,
    pause: async () => void (clock += 100),
    files: () => requests.filter((r) => r.at <= clock).length,
    pending: () => requests.filter((r) => r.at <= clock && clock < r.at + r.took).length,
  }
}

test("files asked for after a gap in the network are counted", async () => {
  const load = page([
    { at: 0, took: 50 },
    { at: 1_500, took: 50 },
    { at: 3_000, took: 50 },
  ])
  await settled(load)
  assert.equal(load.files(), 3)
  assert.equal(load.now(), 5_000)
})

test("a slow answer keeps the page loading", async () => {
  const load = page([
    { at: 0, took: 5_000 },
    { at: 6_000, took: 50 },
  ])
  await settled(load)
  assert.equal(load.files(), 2)
})

test("a page that never gets quiet fails", async () => {
  await assert.rejects(settled(page([{ at: 0, took: Infinity }])), /still loading after 60000 ms/)
})
