import assert from "node:assert/strict"
import { test } from "node:test"

const { fitColumns } = await import("@/components/List")

const column = (key: string, width: string, from?: "md" | "lg" | "xl") => ({
  key,
  head: key,
  width,
  from,
  cell: () => null,
})

test("a list drops its optional columns, the latest breakpoint first, until the rest fit", () => {
  const people = [
    column("person", "minmax(240px,1.6fr)"),
    column("product", "minmax(120px,1fr)"),
    column("plan", "minmax(80px,0.6fr)", "lg"),
    column("lists", "minmax(120px,1fr)", "xl"),
    column("conversations", "minmax(96px,0.7fr)", "md"),
    column("seen", "minmax(104px,0.8fr)"),
    column("created", "minmax(104px,0.8fr)", "xl"),
  ]
  const keys = (room: number) => fitColumns(people, room, true).map((c) => c.key)
  assert.deepEqual(keys(1100), ["person", "product", "plan", "lists", "conversations", "seen", "created"])
  assert.deepEqual(keys(894), ["person", "product", "plan", "conversations", "seen"])
  assert.deepEqual(keys(700), ["person", "product", "conversations", "seen"])
  assert.deepEqual(keys(500), ["person", "product", "seen"])
  assert.deepEqual(
    keys(Infinity),
    people.map((c) => c.key)
  )
})
