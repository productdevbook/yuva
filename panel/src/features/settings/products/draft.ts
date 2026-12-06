import { capValid } from "@/features/settings/AssignmentFields"
import { categoriesInvalid, cleanCategories } from "@/features/settings/products/categories"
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
export type ProductDraft = {
  name: string
  purpose: InboxPurpose
  product: string | null
  locale: string
  color: string
  greeting: string
  mode: Inbox["mode"]
  promise: number | null
  rating: boolean
  hoursOn: boolean
  days: Weekday[]
  start: string
  end: string
  zone: string
  slug: string
  sender: Record<SenderKey, string>
  categories: InboxFeedbackCategory[]
  assignMode: AssignmentMode
  assignCap: string
  signature: string
}

function uniform(h: BusinessHours) {
  const first = h.intervals[0]
  const days = new Set(h.intervals.map((i) => i.day))
  const same =
    h.intervals.every((i) => i.start === first?.start && i.end === first?.end) && days.size === h.intervals.length
  return { same, days, start: first?.start ?? "09:00", end: first?.end ?? "18:00" }
}

export function draftOf(inbox: Inbox): ProductDraft {
  const h = inbox.business_hours
  const u = uniform(h)
  const sender = inbox.sender ?? {}
  return {
    name: inbox.name,
    purpose: inbox.purpose,
    product: inbox.product_inbox_id,
    locale: inbox.default_locale,
    color: inbox.branding.color ?? "#d4431c",
    greeting: inbox.branding.greeting ?? "",
    mode: inbox.mode,
    promise: inbox.expected_reply_minutes ?? null,
    rating: inbox.ask_for_rating,
    hoursOn: h.enabled,
    days: WEEKDAYS.filter((d) =>
      h.intervals.length ? u.days.has(d) : ["mon", "tue", "wed", "thu", "fri"].includes(d)
    ),
    start: u.start,
    end: u.end === "24:00" ? "23:59" : u.end,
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
    categories: categoriesInvalid(d.categories, d.locale),
    cap: !capValid(d.assignCap),
  }
}

export function changes(inbox: Inbox, d: ProductDraft): InboxUpdate {
  const base = draftOf(inbox)
  const body: InboxUpdate = {}
  if (d.name.trim() !== base.name) body.name = d.name.trim()
  if (d.purpose !== base.purpose) body.purpose = d.purpose
  if (d.purpose === "mail" && d.product !== base.product) body.product_inbox_id = d.product
  if (d.locale !== base.locale) body.default_locale = d.locale
  if (d.mode !== base.mode) body.mode = d.mode
  if (d.promise !== base.promise) body.expected_reply_minutes = d.promise
  if (d.rating !== base.rating) body.ask_for_rating = d.rating
  if (d.color !== base.color || d.greeting !== base.greeting)
    body.branding = { ...inbox.branding, color: d.color, greeting: d.greeting || undefined }
  if (d.hoursOn !== base.hoursOn || d.start !== base.start || d.end !== base.end || d.days.join() !== base.days.join())
    body.business_hours = {
      enabled: d.hoursOn,
      intervals: WEEKDAYS.filter((x) => d.days.includes(x)).map((day) => ({ day, start: d.start, end: d.end })),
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
