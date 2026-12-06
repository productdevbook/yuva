const MIB = 1024 * 1024
export const MAX_TYPES = 100
export const TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/(\*|[a-z0-9][a-z0-9!#$&^_.+-]*)$/

export function mibText(bytes: number | undefined, locale: string) {
  return bytes === undefined
    ? ""
    : new Intl.NumberFormat(locale, { maximumFractionDigits: 2, useGrouping: false }).format(bytes / MIB)
}

export function parseMib(raw: string) {
  const text = raw.trim()
  if (!/^\d+(?:[.,]\d+)?$/.test(text)) return Number.NaN
  return Math.round(Number(text.replace(",", ".")) * MIB)
}

export function parseTypes(raw: string) {
  const out: string[] = []
  for (const x of raw.toLowerCase().split(/[\s,;]+/)) if (x && !out.includes(x)) out.push(x)
  return out
}
