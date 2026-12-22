import assert from "node:assert/strict"
import { test } from "node:test"

import { spots } from "@/features/settings/ai/spots"

const marked = (line: string, locale = "en") => spots(line, locale).map(([a, b]) => line.slice(a, b))

test("prices, phone numbers and references are marked whole", () => {
  assert.deepEqual(marked("The plan costs €1,299.50 a year, or $12 monthly."), ["€1,299.50", "$12"])
  assert.deepEqual(marked("Kargo ücreti 49,90 TL ve %5 indirim", "tr"), ["49,90 TL", "%5"])
  assert.deepEqual(marked("Call +49 30 1234-567 (or 0800 111)."), ["+49 30 1234-567", "0800 111"])
  assert.deepEqual(marked("Pay to DE89 3704 0044 within 14 days: 200 EUR"), ["DE89 3704 0044", "14", "200 EUR"])
  assert.deepEqual(marked("価格は1200円です", "ja"), ["1200円"])
})

test("dates are marked with the name of their month, in the language of the text and in English", () => {
  assert.deepEqual(marked("Open from 12 March 2026 to May 5, 2026."), ["12 March 2026", "May 5, 2026"])
  assert.deepEqual(marked("Son gün 5 Mart 2026.", "tr"), ["5 Mart 2026"])
  assert.deepEqual(marked("Gültig ab 1. Januar 2027", "de"), ["1. Januar 2027"])
  assert.deepEqual(marked("We may help you in March."), [])
})

test("addresses are marked, on the web, by mail and in the street", () => {
  assert.deepEqual(marked("Write to help@example.com or see https://example.com/a?b=1."), [
    "help@example.com",
    "https://example.com/a?b=1",
  ])
  assert.deepEqual(marked("Visit us at 221B Baker Street, London NW1 6XE today"), ["221B Baker Street, London NW1 6XE"])
  assert.deepEqual(marked("Büro: Musterstraße 12, 10115 Berlin", "de"), ["Büro: Musterstraße 12, 10115 Berlin"])
})

test("the numbers of a list and plain words are not marked", () => {
  assert.deepEqual(marked("1. Open the settings"), [])
  assert.deepEqual(marked("2. Wait 30 seconds"), ["30"])
  assert.deepEqual(marked("Nothing to compare here."), [])
})
