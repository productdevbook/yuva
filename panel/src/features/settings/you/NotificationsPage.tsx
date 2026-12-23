import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { SettingCard, SwitchRow } from "@/components/SettingRow"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { FollowCard } from "@/features/settings/you/FollowCard"
import { When } from "@/features/settings/you/NotificationEvents"
import { useNotificationSettings } from "@/features/settings/you/notificationQueries"
import { ReportMailCard } from "@/features/settings/you/ReportMail"
import { PauseCard, QuietHoursCard } from "@/features/settings/you/QuietHours"
import { PushDevices } from "@/features/settings/you/PushDevices"
import { notificationPermission, playAlertSound, setTabAlerts, useTabAlerts } from "@/lib/alerts"
import { useSession } from "@/lib/session"

function TabAlerts() {
  const on = useTabAlerts()
  const [permission, setPermission] = useState(notificationPermission)
  return (
    <SettingCard title={<Trans>In this browser tab</Trans>}>
      <SwitchRow
        title={<Trans>Alert me while the tab is in the background</Trans>}
        text={
          <Trans>
            A desktop notification and a short sound for new messages in conversations assigned to you or to nobody.
            Kept in this browser only.
          </Trans>
        }
        checked={on}
        onChange={setTabAlerts}
      />
      {on && (
        <div className="y-row y-wrap y-s13 y-q px-4 pb-3">
          <Button variant="outline" size="sm" onClick={playAlertSound}>
            <Trans>Play the sound</Trans>
          </Button>
          {permission === "denied" && (
            <Trans>
              Desktop notifications are blocked for this site in the browser's settings, so only the sound plays.
            </Trans>
          )}
          {permission === "unsupported" && (
            <Trans>This browser cannot show desktop notifications, so only the sound plays.</Trans>
          )}
          {permission === "default" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void Notification.requestPermission().then(setPermission)}
            >
              <Trans>Allow desktop notifications</Trans>
            </Button>
          )}
        </div>
      )}
    </SettingCard>
  )
}

export function NotificationsPage() {
  const { me } = useSession()
  const settings = useNotificationSettings()
  return (
    <SettingsPage
      part="notifications"
      wide
      intro={<Trans>What you hear about, and where: push on your devices, alerts in this tab, or e-mail.</Trans>}
    >
      <Loaded query={settings}>{(data) => <When settings={data} />}</Loaded>
      <TabAlerts />
      <PushDevices />
      <QuietHoursCard key={JSON.stringify(me.person.quiet_hours ?? null)} />
      <PauseCard />
      <ReportMailCard />
      {settings.data && <FollowCard settings={settings.data} />}
    </SettingsPage>
  )
}
