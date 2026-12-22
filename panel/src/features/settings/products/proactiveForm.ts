import { cleanGreetings, greetingsInvalid, type Greetings } from "@/features/settings/products/greetings"
import { ApiError, type ProactiveMessage, type ProactiveMessageCreate, type ProactiveMessageUpdate } from "@/lib/api"

export const MAX_PROACTIVE = 20
export const MAX_PAGES = 10
export const MAX_DELAY = 3600
export const PROACTIVE_NAME_MAX = 80
export const PROACTIVE_TEXT_MAX = 500
const PAGE_MAX = 500

export type ProactiveForm = {
  name: string
  text: string
  translations: Greetings
  pages: string
  delay: string
  hoursOnly: boolean
  enabled: boolean
}

export function proactiveForm(m?: ProactiveMessage): ProactiveForm {
  return {
    name: m?.name ?? "",
    text: m?.text ?? "",
    translations: m?.translations ?? {},
    pages: m?.url_patterns.join("\n") ?? "",
    delay: String(m?.delay_seconds ?? 0),
    hoursOnly: m?.business_hours_only ?? false,
    enabled: m?.enabled ?? true,
  }
}

export function pagesOf(raw: string) {
  const lines = raw
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean)
  const pages = [...new Set(lines)]
  return { pages, bad: pages.filter((p) => !/^\/[^?#\p{Cc}]*$/u.test(p) || [...p].length > PAGE_MAX) }
}

export function delayValid(raw: string) {
  return /^\d+$/.test(raw) && Number(raw) <= MAX_DELAY
}

export function proactiveValid(f: ProactiveForm) {
  const { pages, bad } = pagesOf(f.pages)
  return (
    !!f.name.trim() &&
    !!f.text.trim() &&
    !greetingsInvalid(f.translations) &&
    pages.length > 0 &&
    pages.length <= MAX_PAGES &&
    bad.length === 0 &&
    delayValid(f.delay)
  )
}

export function proactiveInput(f: ProactiveForm): ProactiveMessageCreate {
  return {
    name: f.name.trim(),
    text: f.text.trim(),
    translations: cleanGreetings(f.translations),
    url_patterns: pagesOf(f.pages).pages,
    delay_seconds: Number(f.delay),
    business_hours_only: f.hoursOnly,
    enabled: f.enabled,
  }
}

export function proactiveChanges(f: ProactiveForm, stored: ProactiveMessage): ProactiveMessageUpdate {
  const was = proactiveInput(proactiveForm(stored))
  const now = proactiveInput(f)
  return Object.fromEntries(
    Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k as keyof typeof was]))
  )
}

export function proactiveErrorField(err: unknown) {
  if (!(err instanceof ApiError) || err.status !== 400) return null
  return /^(name|text|url_patterns|delay_seconds|translations\.[a-z0-9-]+) /.exec(err.detail ?? "")?.[1] ?? null
}
