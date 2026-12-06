import { useLingui } from "@lingui/react/macro"

export function formatBytes(n: number, locale: string) {
  const units = ["B", "KB", "MB", "GB"]
  let i = 0
  let v = n
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: i === 0 ? 0 : 1 }).format(v)} ${units[i]}`
}

export function formatDate(iso: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso))
}

export function formatDateTime(iso: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso))
}

export function formatRelative(iso: string, locale: string, now = Date.now()) {
  const sec = Math.round((new Date(iso).getTime() - now) / 1000)
  const abs = Math.abs(sec)
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" })
  if (abs < 5) return rtf.format(0, "second")
  if (abs < 60) return rtf.format(sec, "second")
  if (abs < 3600) return rtf.format(Math.round(sec / 60), "minute")
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), "hour")
  if (abs < 7 * 86400) return rtf.format(Math.round(sec / 86400), "day")
  return formatDateTime(iso, locale)
}

export function formatShort(iso: string, locale: string, now = new Date()) {
  const d = new Date(iso)
  const sameDay = d.toDateString() === now.toDateString()
  if (sameDay) return new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(d)
  const sameYear = d.getFullYear() === now.getFullYear()
  return new Intl.DateTimeFormat(locale, sameYear ? { day: "numeric", month: "short" } : { dateStyle: "short" }).format(
    d
  )
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toLocaleUpperCase()
}

export function formatDuration(seconds: number, locale: string) {
  const unit = seconds < 60 ? "second" : seconds < 3600 ? "minute" : seconds < 86400 ? "hour" : "day"
  const size = { second: 1, minute: 60, hour: 3600, day: 86400 }[unit]
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: 0 }).format(
    Math.round(seconds / size)
  )
}

export function formatMs(ms: number, locale: string) {
  if (ms >= 1000)
    return new Intl.NumberFormat(locale, { style: "unit", unit: "second", maximumFractionDigits: 1 }).format(ms / 1000)
  return new Intl.NumberFormat(locale, { style: "unit", unit: "millisecond", maximumFractionDigits: 0 }).format(ms)
}

export function languageName(tag: string, locale: string) {
  try {
    const name = new Intl.DisplayNames([locale], { type: "language" }).of(tag)
    return name && name.toLowerCase() !== tag.toLowerCase() ? name : tag
  } catch {
    return tag
  }
}

export function useLanguageName() {
  const { i18n } = useLingui()
  return (tag: string) => languageName(tag, i18n.locale)
}

export function canonicalTag(raw: string): string | null {
  const s = raw.trim().replace(/_/g, "-")
  if (!/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(s) || s.length > 35) return null
  try {
    return Intl.getCanonicalLocales(s)[0] ?? null
  } catch {
    return null
  }
}

export function formatWhen(at: Date | string, locale: string, now = new Date()) {
  const d = typeof at === "string" ? new Date(at) : at
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d)
}

export function useDayLabel() {
  const { t, i18n } = useLingui()
  return (iso: string) => {
    const d = new Date(iso)
    const today = new Date()
    const yesterday = new Date()
    yesterday.setDate(today.getDate() - 1)
    if (d.toDateString() === today.toDateString()) return t`Today`
    if (d.toDateString() === yesterday.toDateString()) return t`Yesterday`
    const sameYear = d.getFullYear() === today.getFullYear()
    return new Intl.DateTimeFormat(
      i18n.locale,
      sameYear ? { weekday: "long", day: "numeric", month: "long" } : { dateStyle: "long" }
    ).format(d)
  }
}

export function formatWait(seconds: number, locale: string) {
  const unit = seconds < 3600 ? "minute" : seconds < 86400 ? "hour" : "day"
  const size = { minute: 60, hour: 3600, day: 86400 }[unit]
  // In Turkish the narrow form of an hour is "s", which reads as seconds.
  const unitDisplay = locale === "tr" ? "short" : "narrow"
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay })
    .format(Math.floor(seconds / size))
    .replace(/\.$/, "")
}

export function formatSpan(seconds: number, locale: string) {
  if (seconds < 60) return formatDuration(seconds, locale)
  const minutes = Math.round(seconds / 60)
  const rest = minutes >= 1440 ? Math.floor((minutes % 1440) / 60) * 60 : minutes >= 60 ? minutes % 60 : 0
  const whole = formatWait(minutes * 60, locale)
  return rest > 0 ? `${whole} ${formatWait(rest * 60, locale)}` : whole
}
