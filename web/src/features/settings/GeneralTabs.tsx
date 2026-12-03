import { TopPortal } from "@/components/common"
import { useSettingsAbout, useSettingsNames, type SettingsPlace } from "@/features/settings/SettingsFrame"
import { SettingsHeader } from "@/components/common/SettingsShell"

export function GeneralHeader({ current, plain }: { current: SettingsPlace; plain?: boolean }) {
  const names = useSettingsNames()
  const about = useSettingsAbout()
  return <SettingsHeader title={names.place[current]} description={!plain && about[current]} />
}

export function Intro({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <>
      <p className="m-0 text-small text-muted-foreground">{children}</p>
      {action && <TopPortal>{action}</TopPortal>}
    </>
  )
}
