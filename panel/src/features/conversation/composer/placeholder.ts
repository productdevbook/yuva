import { useLingui } from "@lingui/react/macro"

import { firstName } from "@/features/conversation/actions"

export function usePlaceholder(name: string, note: boolean, fallback?: { to?: string }) {
  const { t } = useLingui()
  const first = firstName(name)
  if (note) return t`Write a note for the team`
  if (fallback?.to) return t`Write a reply to ${first}, it goes out as an e-mail`
  if (fallback) return t`Write a reply to ${first}, it shows when they come back`
  return t`Write a reply to ${first}`
}
