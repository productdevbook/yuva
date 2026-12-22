import type { Source } from "@/features/conversation/ai/source"
import type { Message } from "@/lib/api"

type Range = [start: number, end: number]

export type Taken = { id: string; text: string; ranges: Range[] }

const NONE: Taken[] = []

export const takenAt = (id: string, text: string, start: number): Taken => ({
  id,
  text,
  ranges: text ? [[start, start + text.length]] : [],
})

type Text = { body: string; taken?: Taken[]; source?: Source }

export function joined(first: Text, second: Text) {
  if (!first.body.trim() || !second.body.trim()) {
    const { body, taken = [], source } = second.body.trim() ? second : first
    return { body, taken, source }
  }
  const start = `${first.body.trimEnd()}\n\n`
  const moved = (second.taken ?? []).map((x) => ({
    ...x,
    ranges: x.ranges.map(([a, b]): Range => [a + start.length, b + start.length]),
  }))
  return {
    body: start + second.body,
    taken: [...(first.taken ?? []), ...moved],
    source: second.source ?? first.source,
  }
}

export function asOwn<T extends Text>(text: T): T {
  const id = text.source?.id
  return { ...text, source: undefined, taken: text.taken?.filter((x) => x.id !== id) }
}

export function goneDrafts(taken: Taken[], items: Message[] | undefined) {
  const gone = items ? taken.filter((x) => x.ranges.length > 0 && !items.some((m) => m.id === x.id && m.draft)) : NONE
  return gone.length > 0 ? gone : NONE
}

const isHigh = (unit: number) => unit >= 0xd800 && unit < 0xdc00
const isLow = (unit: number) => unit >= 0xdc00 && unit < 0xe000

function changeOf(before: string, after: string) {
  const most = Math.min(before.length, after.length)
  let start = 0
  while (start < most && before[start] === after[start]) start++
  if (start > 0 && isHigh(before.charCodeAt(start - 1))) start--
  let same = 0
  while (same < most - start && before[before.length - 1 - same] === after[after.length - 1 - same]) same++
  if (same > 0 && isLow(before.charCodeAt(before.length - same))) same--
  return { start, end: before.length - same, shift: after.length - before.length }
}

const spliced = (taken: Taken[], start: number, end: number, shift: number): Taken[] =>
  taken.map((x) => ({
    ...x,
    ranges: x.ranges.flatMap(([a, b]): Range[] => [
      ...(a < start ? [[a, Math.min(b, start)] as Range] : []),
      ...(b > end ? [[Math.max(a, end) + shift, b + shift] as Range] : []),
    ]),
  }))

export function followEdit(taken: Taken[], before: string, after: string): Taken[] {
  if (taken.length === 0 || before === after) return taken
  const { start, end, shift } = changeOf(before, after)
  return spliced(taken, start, end, shift)
}

const isSpace = (text: string | undefined) => !!text && /\s/.test(text)

function gapFor(space: string) {
  const breaks = space.split("\n").length - 1
  return breaks > 1 ? "\n\n" : breaks === 1 ? "\n" : " "
}

export function withoutDrafts(body: string, taken: Taken[], gone: Taken[]) {
  const ids = new Set(gone.map((x) => x.id))
  const next = () => all.find((x) => ids.has(x.id) && x.ranges.length > 0)?.ranges[0]
  let text = body
  let all = taken
  for (let range = next(); range; range = next()) {
    let [start, end] = range
    while (isSpace(text[start - 1])) start--
    while (isSpace(text[end])) end++
    const space = text.slice(start, range[0]) + text.slice(range[1], end)
    const gap = start === 0 || end === text.length ? "" : gapFor(space)
    text = text.slice(0, start) + gap + text.slice(end)
    all = spliced(all, start, end, gap.length - (end - start))
  }
  return { body: text, taken: all.filter((x) => !ids.has(x.id)) }
}
