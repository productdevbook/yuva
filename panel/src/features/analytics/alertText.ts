import { plural } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"

import type { AnalyticsAlert, AnalyticsAlertKind } from "@/lib/api"
import { formatDate, formatDateTime } from "@/lib/format"

export const ALERT_KINDS: AnalyticsAlertKind[] = ["spike", "drop", "goal_drop", "support_load", "new_referrer"]

export function useAlertText() {
  const { t, i18n } = useLingui()
  const n = (v: number) => new Intl.NumberFormat(i18n.locale, { maximumFractionDigits: 1 }).format(v)
  const kind: Record<AnalyticsAlertKind, string> = {
    spike: t`Traffic spike`,
    drop: t`Traffic drop`,
    goal_drop: t`Goal drop`,
    support_load: t`Support load`,
    new_referrer: t`New referrer`,
  }
  const help: Record<AnalyticsAlertKind, string> = {
    spike: t`Views of the last two hours are at least three times the same hours of the week before.`,
    drop: t`Views of the last two hours are at most half the same hours of the week before.`,
    goal_drop: t`A goal’s conversions yesterday were at most half its daily average of the week before.`,
    support_load: t`Conversations per 1,000 views yesterday were at least twice the rate of the 28 days before.`,
    new_referrer: t`A site sent 10 or more visits yesterday and none in the 28 days before.`,
  }
  const sentence = (a: AnalyticsAlert) => {
    const now = n(a.current)
    const usual = n(a.baseline)
    const count = Math.round(a.current * 10) / 10
    switch (a.kind) {
      case "spike":
        return t`Views rose to ${now} in two hours, against ${usual} usually.`
      case "drop":
        return t`Views fell to ${now} in two hours, against ${usual} usually.`
      case "goal_drop": {
        const goal = a.goal_name ?? ""
        return plural(count, {
          one: `Goal “${goal}” had # conversion, against ${usual} a day on average in the week before.`,
          other: `Goal “${goal}” had # conversions, against ${usual} a day on average in the week before.`,
        })
      }
      case "support_load":
        return plural(count, {
          one: `# conversation per 1,000 views, against ${usual} in the 28 days before.`,
          other: `# conversations per 1,000 views, against ${usual} in the 28 days before.`,
        })
      case "new_referrer": {
        const site = a.referrer ?? ""
        return plural(count, {
          one: `${site} sent # visit, and none in the 28 days before.`,
          other: `${site} sent # visits, and none in the 28 days before.`,
        })
      }
    }
  }
  return { kind, help, sentence }
}

export function alertTime(a: AnalyticsAlert, locale: string, timeZone: string) {
  if (!a.hours_from || !a.hours_to) return formatDate(`${a.day}T12:00:00Z`, locale)
  const from = new Date(a.hours_from)
  const to = new Date(a.hours_to)
  try {
    const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone }).format(from)
    const hour = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone })
    return `${day}, ${hour.format(from)}–${hour.format(to)}`
  } catch {
    return formatDateTime(a.hours_from, locale)
  }
}
