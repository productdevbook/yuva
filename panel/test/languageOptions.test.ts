import assert from "node:assert/strict"
import { test } from "node:test"

import "./browser.ts"

const { languageOptions } = await import("@/lib/languageOptions")

const first = (typed: string, exclude: string[] = []) => languageOptions(typed, "", exclude, "en")[0]

test("the language whose name starts with the typed text comes first", () => {
  assert.equal(first("german"), "de")
  assert.equal(first("tü"), "tr")
  assert.equal(first("jap"), "ja")
})

test("a typed tag comes before languages that only contain it", () => {
  assert.equal(first("en"), "en")
  assert.equal(first("he"), "he")
  assert.equal(first("pt-ao"), "pt-AO")
})

test("a second code of a listed language is not offered", () => {
  assert.equal(first("ger"), "de")
  assert.ok(!languageOptions("ger", "", ["de"], "en").includes("ger"))
})

test("languages already added are left out and the rest is by name", () => {
  const names = languageOptions("", "", ["DE"], "en")
  assert.ok(!names.includes("de"))
  assert.deepEqual(names.slice(0, 3), ["ar", "bn", "pt-BR"])
})
