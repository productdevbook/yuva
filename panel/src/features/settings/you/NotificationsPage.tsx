import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { SettingCard, SettingLine } from "@/components/SettingRow"
import { Lead } from "@/components/SettingsBlocks"
import { Switch } from "@/components/ui/switch"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { EVENTS } from "@/features/settings/you/events"
import { FollowCard } from "@/features/settings/you/FollowCard"
import { When } from "@/features/settings/you/NotificationEvents"
import { useMemberDevices, useNotificationSettings } from "@/features/settings/you/notificationQueries"
import { ReportMailCard } from "@/features/settings/you/ReportMail"
import { PauseCard, QuietHoursCard } from "@/features/settings/you/QuietHours"
import { phonesGetPush } from "@/features/settings/you/phones"
import { PushDevices } from "@/features/settings/you/PushDevices"
import { notificationPermission, playAlertSound, setTabAlerts, useTabAlerts } from "@/lib/alerts"
import { api, unwrap, useVersion } from "@/lib/api"
import { pushKeys } from "@/lib/push"
import { useSession } from "@/lib/session"

function TabAlerts() {
  const { t } = useLingui()
  const on = useTabAlerts()
  const [permission, setPermission] = useState(notificationPermission)
  return (
    <SettingCard
      title={<Trans>In this browser tab</Trans>}
      action={
        on && (
          <Button variant="ghost" size="sm" onClick={playAlertSound}>
            <Trans>Play the sound</Trans>
          </Button>
        )
      }
    >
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
        {on && permission !== "granted" && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-quiet">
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

function Summary() {
  const settings = useNotificationSettings().data
  const browsers = useQuery({
    queryKey: pushKeys.subscriptions,
    queryFn: () => unwrap(api.GET("/v1/me/push-subscriptions")).then((r) => r.items),
    enabled: false,
  }).data?.length
  const phones = useMemberDevices().data?.length
  const phonesOn = phonesGetPush(useVersion().data)
  const devices = (browsers ?? 0) + (phonesOn ? (phones ?? 0) : 0)
  if (!settings) return null
  const mailed = EVENTS.filter((e) => settings.events[e].email).length
  return (
    <Lead>
      {devices ? (
        <>
          <Plural value={devices} one="Push goes to # device." other="Push goes to # devices." />{" "}
        </>
      ) : null}
      <Plural value={mailed} one="# event also comes by e-mail." other="# events also come by e-mail." />
    </Lead>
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
      <Summary />
      <PushDevices />
      <QuietHoursCard key={JSON.stringify(me.person.quiet_hours ?? null)} />
      <PauseCard />
      <ReportMailCard />
      <TabAlerts />
      <Loaded query={settings}>
        {(data) => (
          <>
            <When settings={data} />
            <FollowCard settings={data} />
          </>
        )}
      </Loaded>
    </SettingsPage>
  )
}
