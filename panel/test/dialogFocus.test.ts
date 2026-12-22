import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { afterEach, test } from "node:test"

import { openersFrom, returnTarget } from "@/hooks/use-opener"

type Fake = { name: string; id: string; isConnected: boolean; popup?: Fake; contains: (el: unknown) => boolean }

const had = Object.getOwnPropertyDescriptor(globalThis, "document")
const escaper = Object.getOwnPropertyDescriptor(globalThis, "CSS")

function element(name: string, popup?: Fake): Fake {
  const el: Fake = { name, id: name, isConnected: true, popup, contains: (x) => x === el || (x as Fake)?.popup === el }
  return Object.assign(el, { closest: () => el.popup ?? null })
}

function page(controls: Record<string, Fake> = {}) {
  const body = element("body")
  const document = {
    body,
    activeElement: body,
    querySelector: (selector: string) => controls[/"(.*)"/.exec(selector)?.[1] ?? ""] ?? null,
  }
  Object.defineProperty(globalThis, "document", { configurable: true, value: document })
  Object.defineProperty(globalThis, "CSS", { configurable: true, value: { escape: (s: string) => s } })
  return document
}

afterEach(() => {
  if (had) Object.defineProperty(globalThis, "document", had)
  else Reflect.deleteProperty(globalThis, "document")
  if (escaper) Object.defineProperty(globalThis, "CSS", escaper)
  else Reflect.deleteProperty(globalThis, "CSS")
})

const from = (el: Fake) => openersFrom(el as never) as unknown as Fake[]
const back = (openers: Fake[], popup: Fake) => returnTarget(openers as never, popup as never) as unknown

test("a closed dialog gives the focus back to the button that opened it", () => {
  page()
  const button = element("button")
  assert.equal(back(from(button), element("dialog")), button)
})

test("a dialog opened from a menu gives it to the menu's button, for the menu item is gone", () => {
  const button = element("button")
  page({ menu: button })
  const item = element("item", element("menu"))
  const openers = from(item)
  item.isConnected = false
  assert.equal(back(openers, element("dialog")), button)
})

test("the field focused inside the closing dialog does not count as a move, a field elsewhere does", () => {
  const document = page()
  const button = element("button")
  const dialog = element("dialog")
  document.activeElement = element("field", dialog)
  assert.equal(back(from(button), dialog), button)
  document.activeElement = element("reply")
  assert.equal(back(from(button), dialog), false)
})

test("nothing left to return to leaves the choice to the dialog", () => {
  page()
  const button = element("button")
  const openers = from(button)
  button.isConnected = false
  assert.equal(back(openers, element("dialog")), true)
})

test("dialogs and sheets that close by unmounting are built on the parts that return the focus", () => {
  const src = new URL("../src/", import.meta.url)
  const direct = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !file.startsWith("components/ui/"))
    .filter((file) => {
      const text = readFileSync(new URL(file, src), "utf8")
      return /<(?:Dialog|Sheet)\s+open\b(?!=)/.test(text) && !text.includes("useOpener(")
    })
  assert.deepEqual(direct, [])
})
