import { useLingui } from "@lingui/react/macro"

import { PageTabs } from "@/components/PageTabs"
import { useAiOff } from "@/features/settings/ai/useAi"
import { useAddress } from "@/hooks/use-address"
import { address } from "@/lib/address"

export const SUPPORT_TABS = ["overview", "sla", "team", "ratings", "ai"] as const
export type SupportTab = (typeof SUPPORT_TABS)[number]

const KEPT = ["range", "from", "to", "product"]

export function useSupportTitles(): Record<SupportTab, string> {
  const { t } = useLingui()
  return {
    overview: t`Overview`,
    sla: t`Response times`,
    team: t`Team performance`,
    ratings: t`Satisfaction`,
    ai: t`AI agent`,
  }
}

export function useSupportPages(current: SupportTab) {
  const noAi = useAiOff()
  const titles = useSupportTitles()
  const { params } = useAddress()
  const query = new URLSearchParams()
  for (const key of KEPT) {
    const value = params.get(key)
    if (value) query.set(key, value)
  }
  return SUPPORT_TABS.filter((k) => k !== current && (!noAi || k !== "ai")).map((k) => ({
    key: k,
    label: titles[k],
    to: address(k === "overview" ? "/reports" : `/reports/${k}`, query),
  }))
}

export function SupportTabs({ current }: { current: SupportTab }) {
  const { t } = useLingui()
  const { params } = useAddress()
  const noAi = useAiOff()
  const titles = useSupportTitles()
  const query = new URLSearchParams()
  for (const key of KEPT) {
    const value = params.get(key)
    if (value) query.set(key, value)
  }
  return (
    <PageTabs
      label={t`Report pages`}
      current={current}
      tabs={SUPPORT_TABS.filter((k) => !noAi || k !== "ai").map((k) => ({
        key: k,
        label: titles[k],
        to: address(k === "overview" ? "/reports" : `/reports/${k}`, query),
      }))}
    />
  )
}
