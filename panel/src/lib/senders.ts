import { useMemo } from "react"

import { useMyAddresses } from "@/features/settings/queries"
import type { Channel, MemberAddress } from "@/lib/api"

export function catchAllDomain(channel?: Channel) {
  const address = channel?.email?.address
  return address?.startsWith("*@") ? address.slice(2).toLowerCase() : undefined
}

const ADDRESS = /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[^\s@,;<>"()]+$/

export function isAddress(value: string) {
  return ADDRESS.test(value)
}

export type FromProblem = "invalid" | "domain"

export function fromProblem(value: string, domain: string, own: string[]): FromProblem | undefined {
  const address = value.trim().toLowerCase()
  if (!address) return undefined
  if (!isAddress(address)) return "invalid"
  return address.endsWith(`@${domain}`) || own.includes(address) ? undefined : "domain"
}

export function useOwnSenders(channelIds: string[]): MemberAddress[] {
  const all = useMyAddresses().data
  const key = channelIds.join(",")
  return useMemo(() => {
    const ids = new Set(key ? key.split(",") : [])
    return (all ?? []).filter((a) => a.verified && a.usable_channel_ids.some((id) => ids.has(id)))
  }, [all, key])
}

export function parseAddresses(text: string) {
  const valid: string[] = []
  const invalid: string[] = []
  for (const part of text.split(/[\s,;]+/)) {
    const address = part.replace(/^<|>$/g, "").toLowerCase()
    if (!address) continue
    if (isAddress(address)) valid.push(address)
    else invalid.push(part)
  }
  return { valid, invalid }
}
