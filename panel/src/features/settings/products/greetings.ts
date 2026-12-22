export const GREETING_MAX = 500
export const MAX_GREETING_LANGUAGES = 50

export type Greetings = Record<string, string>

export function cleanGreetings(texts: Greetings): Greetings {
  return Object.fromEntries(
    Object.entries(texts)
      .map(([lang, text]) => [lang.toLowerCase(), text.trim()] as const)
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
  )
}

export function sameGreetings(a: Greetings, b: Greetings) {
  return JSON.stringify(cleanGreetings(a)) === JSON.stringify(cleanGreetings(b))
}

export function greetingMissing(greeting: string, texts: Greetings) {
  return !greeting.trim() && Object.keys(texts).length > 0
}

export function greetingsInvalid(texts: Greetings) {
  return Object.keys(texts).length > MAX_GREETING_LANGUAGES || Object.values(texts).some((text) => !text.trim())
}
