import "@/features/analytics/i18n"

import { useLingui } from "@lingui/react/macro"

import { Choices } from "@/components/Choices"
import { useCurrentProperty } from "@/features/analytics/current"
import { Alerts } from "@/features/analytics/settings/Alerts"
import { DeleteData } from "@/features/analytics/settings/DeleteData"
import { Exports } from "@/features/analytics/settings/Exports"
import { General } from "@/features/analytics/settings/General"
import { Health } from "@/features/analytics/settings/Health"
import { Install } from "@/features/analytics/settings/Install"
import { Sharing } from "@/features/analytics/settings/Sharing"
import { TestEvents } from "@/features/analytics/settings/TestEvents"
import { Tracking } from "@/features/analytics/settings/Tracking"
import { useAddress } from "@/hooks/use-address"
import { useSession } from "@/lib/session"

const MANAGER = ["general", "tracking", "install", "test", "health", "alerts", "sharing", "data"] as const
const MEMBER = ["install", "test", "tracking", "health", "alerts", "sharing", "data"] as const

export function Settings() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const p = useCurrentProperty()
  const { params, set } = useAddress()
  const tabs = canManage ? MANAGER : MEMBER
  const tab = tabs.find((x) => x === params.get("tab")) ?? tabs[0]
  const names: Record<(typeof MANAGER)[number], string> = {
    general: t`General`,
    tracking: t`Tracking`,
    install: t`Install`,
    test: t`Test events`,
    health: t`Health`,
    alerts: t`Alerts and reports`,
    sharing: t`Sharing`,
    data: t`Data`,
  }
  return (
    <div className="flex flex-col gap-6">
      <Choices
        label={t`Settings`}
        value={tab}
        options={tabs.map((v) => [v, names[v]] as const)}
        onChange={(v) => set({ tab: v === tabs[0] ? "" : v, snippet: "" })}
      />
      <div key={tab} className="flex w-full max-w-[640px] flex-col gap-8">
        {tab === "general" && <General p={p} />}
        {tab === "tracking" && <Tracking p={p} />}
        {tab === "install" && <Install p={p} />}
        {tab === "test" && <TestEvents p={p} />}
        {tab === "health" && <Health p={p} />}
        {tab === "alerts" && <Alerts p={p} />}
        {tab === "sharing" && <Sharing p={p} />}
        {tab === "data" && (
          <>
            <Exports p={p} />
            {canManage && <DeleteData p={p} />}
          </>
        )}
      </div>
    </div>
  )
}
