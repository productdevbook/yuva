import { capValid } from "@/features/settings/AssignmentFields"
import { categoriesInvalid, cleanCategories } from "@/features/settings/products/categories"
import {
  cleanGreetings,
  greetingMissing,
  greetingsInvalid,
  sameGreetings,
  type Greetings,
} from "@/features/settings/products/greetings"
import type {
  AssignmentMode,
  BusinessHours,
  Inbox,
  InboxFeedbackCategory,
  InboxPurpose,
  InboxSender,
  InboxUpdate,
  Weekday,
} from "@/lib/api"
import { WEEKDAYS } from "@/lib/enums"
import { timeZones } from "@/lib/utils"

export const PROMISES = [15, 60, 240, 1440]
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

export function senderComplete(s: InboxSender) {
  return !!(s.legal_name && s.postal_address && s.contact)
}

export type SenderKey = keyof InboxSender
export type DayHours = { day: Weekday; on: boolean; start: string; end: string }
export type ProductDraft = {
  name: string
  description: string
  languages: string[]
  purpose: InboxPurpose
  product: string | null
  locale: string
  color: string
  greeting: string
  greetings: Greetings
  mode: Inbox["mode"]
  promise: number | null
  rating: boolean
  hoursOn: boolean
  week: DayHours[]
  zone: string
  slug: string
  sender: Record<SenderKey, string>
  categories: InboxFeedbackCategory[]
  assignMode: AssignmentMode
  assignCap: string
  signature: string
}

const WORKDAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri"]

function weekOf(h: BusinessHours): DayHours[] {
  return WEEKDAYS.map((day) => {
    const i = h.intervals.find((x) => x.day === day)
    const end = i?.end ?? "18:00"
    return {
      day,
      on: h.intervals.length ? !!i : WORKDAYS.includes(day),
      start: i?.start ?? "09:00",
      end: end === "24:00" ? "23:59" : end,
    }
  })
}

export function draftOf(inbox: Inbox): ProductDraft {
  const h = inbox.business_hours
  const sender = inbox.sender ?? {}
  return {
    name: inbox.name,
    description: inbox.description,
    languages: inbox.languages,
    purpose: inbox.purpose,
    product: inbox.product_inbox_id,
    locale: inbox.default_locale,
    color: inbox.branding.color ?? "#d4431c",
    greeting: inbox.branding.greeting ?? "",
    greetings: inbox.branding.greeting_translations ?? {},
    mode: inbox.mode,
    promise: inbox.expected_reply_minutes ?? null,
    rating: inbox.ask_for_rating,
    hoursOn: h.enabled,
    week: weekOf(h),
    zone: inbox.timezone,
    slug: inbox.slug,
    sender: {
      legal_name: sender.legal_name ?? "",
      postal_address: sender.postal_address ?? "",
      registration: sender.registration ?? "",
      contact: sender.contact ?? "",
    },
    categories: inbox.feedback_categories,
    assignMode: inbox.assignment_mode,
    assignCap: inbox.assignment_cap ? String(inbox.assignment_cap) : "",
    signature: inbox.signature,
  }
}

export function problems(d: ProductDraft) {
  return {
    name: !d.name.trim(),
    slug: !SLUG.test(d.slug),
    zone: !timeZones().includes(d.zone),
    greeting: greetingMissing(d.greeting, d.greetings),
    greetings: greetingsInvalid(d.greetings),
    categories: categoriesInvalid(d.categories, d.locale),
    cap: !capValid(d.assignCap),
    week: d.hoursOn && d.week.some((x) => x.on && (!x.start || !x.end || x.start >= x.end)),
  }
}

export function changes(inbox: Inbox, d: ProductDraft): InboxUpdate {
  const base = draftOf(inbox)
  const body: InboxUpdate = {}
  if (d.name.trim() !== base.name) body.name = d.name.trim()
  if (d.description !== base.description) body.description = d.description.trim()
  if (d.languages.join() !== base.languages.join()) body.languages = d.languages
  if (d.purpose !== base.purpose) body.purpose = d.purpose
  if (d.purpose === "mail" && d.product !== base.product) body.product_inbox_id = d.product
  if (d.locale !== base.locale) body.default_locale = d.locale
  if (d.mode !== base.mode) body.mode = d.mode
  if (d.promise !== base.promise) body.expected_reply_minutes = d.promise
  if (d.rating !== base.rating) body.ask_for_rating = d.rating
  const translated = !sameGreetings(d.greetings, base.greetings)
  if (d.color !== base.color || d.greeting !== base.greeting || translated)
    body.branding = {
      ...inbox.branding,
      color: d.color === base.color ? inbox.branding.color : d.color,
      greeting: d.greeting || undefined,
      greeting_translations: translated ? cleanGreetings(d.greetings) : undefined,
    }
  if (d.hoursOn !== base.hoursOn || JSON.stringify(d.week) !== JSON.stringify(base.week))
    body.business_hours = {
      enabled: d.hoursOn,
      intervals: d.week.filter((x) => x.on).map(({ day, start, end }) => ({ day, start, end })),
    }
  if (d.zone !== base.zone) body.timezone = d.zone
  if (d.slug !== base.slug) body.slug = d.slug
  const sender: Partial<Record<SenderKey, string | null>> = {}
  for (const k of Object.keys(d.sender) as SenderKey[])
    if (d.sender[k].trim() !== base.sender[k]) sender[k] = d.sender[k].trim() || null
  if (Object.keys(sender).length) body.sender = sender
  if (d.purpose === "mail" && base.purpose !== "mail" && base.assignMode !== "off") body.assignment_mode = "off"
  else if (d.assignMode !== base.assignMode && d.purpose !== "mail") body.assignment_mode = d.assignMode
  if (d.assignCap !== base.assignCap && capValid(d.assignCap))
    body.assignment_cap = d.assignCap === "" ? null : Number(d.assignCap)
  if (d.signature !== base.signature) body.signature = d.signature
  const categories = cleanCategories(d.categories)
  if (JSON.stringify(categories) !== JSON.stringify(cleanCategories(base.categories)))
    body.feedback_categories = categories
  return body
}
