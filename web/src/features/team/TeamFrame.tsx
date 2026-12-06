import { useLingui } from "@lingui/react/macro"

import type { PrimaryAction } from "@/components/shell/PageHeader"
import { usePhoneBackTarget } from "@/components/shell/PhoneBackBar"
import { PlaceFrame, type Views } from "@/components/shell/PlaceFrame"
import { useIsPhone } from "@/hooks/use-media-query"

export type TeamHead = { parts: Views; primary?: PrimaryAction }

export function TeamFrame({ head, open, children }: { head: TeamHead; open: boolean; children: React.ReactNode }) {
  const { t } = useLingui()
  const phone = useIsPhone()
  const listing = phone && !open
  usePhoneBackTarget(listing ? { label: t`Settings`, to: "/settings" } : undefined)
  if (phone && open)
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="team-home">
        {children}
      </div>
    )
  return (
    <PlaceFrame
      title={t`Team`}
      parts={head.parts}
      tabs
      primary={head.primary}
      width="panes"
      testId="team-home"
      headTestId="team-head"
    >
      {children}
    </PlaceFrame>
  )
}
