import { localeCodes } from "@/localeList"
import { canonicalTag, languageName } from "@/lib/format"
import { foldText } from "@/lib/highlight"

export function languageOptions(typed: string, value: string, exclude: string[], locale: string) {
  const name = (tag: string) => languageName(tag, locale)
  const same = (a: string) => (b: string) => a.toLowerCase() === b.toLowerCase()
  const query = foldText(typed.trim())
  const exact = canonicalTag(typed)
  const duplicate = localeCodes.some((code) => code !== exact && exact && name(code) === name(exact))
  const custom = exact && !duplicate ? [exact] : []
  const rank = (tag: string) => {
    if (name(tag) === tag) return 2
    if (tag === exact) return 0
    return [name(tag), languageName(tag, tag)].some((x) => foldText(x).startsWith(query)) ? 1 : 2
  }
  return [...new Set([...localeCodes, ...custom, ...(value ? [value] : [])])]
    .filter((tag) => !exclude.some(same(tag)))
    .toSorted((a, b) => rank(a) - rank(b) || name(a).localeCompare(name(b), locale))
}
