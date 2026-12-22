export type Spot = [start: number, end: number]

const EMAIL = /[^\s@<>()[\]|,;:]+@[^\s@<>()[\]|,;:]+\.\p{L}{2,}/gu
const LINK = /(?:https?:\/\/|www\.)[^\s<>()[\]|]+/giu
const NUMBER =
  /(?:(?<!\p{L})\p{Lu}{1,5}-?)?(?:\p{Sc} ?|[+#(%])?\p{Nd}(?:[\p{Nd}.,:/'’)+–-]|\((?=\p{Nd})|[ \u00a0\u202f](?=\(?\p{Nd}))*(?:[ \u00a0\u202f]?(?:[%‰°]|\p{Sc}|\p{Lu}{2,3}(?!\p{L}))|[年月日時时分秒円元号]|\p{L}{1,3}(?!\p{L}))?/gu
const LIST_MARK = /^\s*\p{Nd}{1,3}[.)]\s/u
const STREET =
  /(?:straße|strasse|str\.|gasse|allee|platz|weg|\b(?:street|st\.|road|rd\.?|avenue|ave\.?|lane|square|drive|boulevard|blvd\.?|rue|place|calle|avenida|plaza|via|piazza|viale|rua|praça|ulica|ul\.|sokak|sokağı|sok\.|sk\.|cadde|caddesi|cad\.|cd\.|bulvarı|mahallesi|mah\.))(?!\p{L})|(?<!\p{L})(?:улица|ул\.|проспект|пр\.|вулиця|вул\.)(?!\p{L})/giu
const WORD = /[^\s,;|]+/gu
const ADDRESS_WORDS = 5

const PUNCTUATION = /[.,:/'’(+–-]+$/u

const months = new Map<string, RegExp>()

function dates(locale: string) {
  const known = months.get(locale)
  if (known) return known
  const names = new Set<string>()
  for (const tag of new Set([locale, "en"]))
    for (const month of ["long", "short"] as const) {
      const format = new Intl.DateTimeFormat([tag, "en"], { day: "numeric", month, timeZone: "UTC" })
      const alone = new Intl.DateTimeFormat([tag, "en"], { month, timeZone: "UTC" })
      for (let m = 0; m < 12; m++) {
        const day = Date.UTC(2026, m, 1)
        names.add(alone.format(day))
        for (const p of format.formatToParts(day)) if (p.type === "month") names.add(p.value)
      }
    }
  const list = [...names]
    .map((n) => n.replace(/\.$/, ""))
    .filter((n) => /^\p{L}/u.test(n))
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  const day = "\\p{Nd}{1,2}(?:\\.|st|nd|rd|th|er|º)?"
  const made = new RegExp(
    `(?:(?<!\\p{Nd})${day} ?(?:de |of |d’|d')?)?(?<!\\p{L})(?:${list.join("|")})(?!\\p{L})\\.?(?: ${day}(?!\\p{Nd}))?(?:,? (?:de |del )?\\p{Nd}{4}(?!\\p{Nd}))?`,
    "giu"
  )
  months.set(locale, made)
  return made
}

function addresses(line: string): Spot[] {
  const words = [...line.matchAll(WORD)].map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }))
  const belongs = (text: string) => /^["“„*]*[\p{Lu}\p{Nd}]/u.test(text)
  return [...line.matchAll(STREET)].flatMap(({ index }): Spot[] => {
    const at = words.findIndex((w) => w.start <= index && index < w.end)
    if (at < 0) return []
    let [first, last] = [at, at]
    while (first > 0 && at - first < ADDRESS_WORDS && belongs(words[first - 1].text)) first--
    while (last < words.length - 1 && last - at < ADDRESS_WORDS && belongs(words[last + 1].text)) last++
    const spot: Spot = [words[first].start, words[last].end]
    return /\p{Nd}/u.test(line.slice(...spot)) ? [spot] : []
  })
}

function tidy(line: string, [start, end]: Spot): Spot {
  let text = line.slice(start, end)
  if (text.startsWith("(") && !text.includes(")")) {
    start++
    text = text.slice(1)
  }
  text = text.replace(PUNCTUATION, "")
  if (text.endsWith(")") && !text.includes("(")) text = text.slice(0, -1).replace(PUNCTUATION, "")
  return [start, start + text.length]
}

export function spots(line: string, locale: string): Spot[] {
  const listMark = LIST_MARK.exec(line)?.[0].length ?? 0
  const all = (re: RegExp): Spot[] => [...line.matchAll(re)].map((m) => [m.index, m.index + m[0].length])
  const digits = /\p{Nd}/u.test(line)
  const found = [
    ...all(EMAIL),
    ...all(LINK),
    ...(digits
      ? [
          ...all(NUMBER).filter(([start]) => start >= listMark),
          ...all(dates(locale)).filter((s) => /\p{Nd}/u.test(line.slice(...s))),
          ...addresses(line),
        ]
      : []),
  ]
    .map((s) => tidy(line, s))
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0])
  const merged: Spot[] = []
  for (const [start, end] of found) {
    const last = merged.at(-1)
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else merged.push([start, end])
  }
  return merged
}
