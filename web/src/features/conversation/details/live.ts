import { hostPath, pageOf } from "@/components/common/Source"
import type { Channel, Contact, Conversation } from "@/lib/api"

function countryOf(contact: Contact, locale: string) {
  const own = contact.attributes?.country
  if (typeof own === "string" && own) return own
  const region = contact.locale?.split(/[-_]/)[1]
  if (!region) return undefined
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(region.toUpperCase())
  } catch {
    return undefined
  }
}

function localTime(zone: string | undefined, locale: string, now: number) {
  if (!zone) return undefined
  try {
    return new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: zone }).format(now)
  } catch {
    return undefined
  }
}

export function liveFacts(
  c: Conversation,
  contact: Contact | undefined,
  channel: Channel | undefined,
  locale: string,
  now: number
) {
  const info = c.client_info ?? contact?.client_info
  const page = pageOf(c)
  return {
    page: page ? hostPath(page) : channel?.name,
    device: info
      ? [info.device_model, [info.os, info.os_version].filter(Boolean).join(" ")].filter(Boolean).join(", ")
      : "",
    place: [contact && countryOf(contact, locale), localTime(info?.timezone, locale, now)].filter(Boolean).join(" · "),
  }
}
