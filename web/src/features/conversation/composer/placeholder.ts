import { useLingui } from "@lingui/react/macro"

import { firstName } from "@/features/conversation/actions"

export function usePlaceholder(name: string, note: boolean, fallback?: { to?: string }) {
  const { t } = useLingui()
  const first = firstName(name)
  if (note) return t`A note for the team… type @ to mention a teammate`
  if (fallback?.to) return t`Write to ${first}… this goes out as an e-mail`
  if (fallback) return t`Write to ${first}… it shows when they come back`
  return t`Write to ${first}…`
}
