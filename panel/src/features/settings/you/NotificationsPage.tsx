import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { SettingCard, SettingLine } from "@/components/SettingRow"
import { Switch } from "@/components/ui/switch"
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
  const { t } = useLingui()
  const on = useTabAlerts()
  const [permission, setPermission] = useState(notificationPermission)
  return (
    <SettingCard title={<Trans>In this browser tab</Trans>}>
      <SettingLine
        title={<Trans>Alert me while the tab is in the background</Trans>}
        text={
          <Trans>
            A desktop notification and a short sound for new messages in conversations assigned to you or to nobody.
            Kept in this browser only.
          </Trans>
        }
        end={
          <Switch
            aria-label={t`Alert me while the tab is in the background`}
            checked={on}
            onCheckedChange={(v) => setTabAlerts(v)}
          />
        }
      >
        {on && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-quiet">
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
      </SettingLine>
    </SettingCard>
  )
}

export function NotificationsPage() {
  const { me } = useSession()
  const settings = useNotificationSettings()
  return (
    <SettingsPage
      part="notifications"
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
