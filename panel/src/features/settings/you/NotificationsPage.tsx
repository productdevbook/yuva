import { Plural, Trans } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Card } from "@/components/SettingsCard"
import { CheckLine, Lead } from "@/components/SettingsBlocks"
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
  const on = useTabAlerts()
  const [permission, setPermission] = useState(notificationPermission)
  return (
    <Card
      title={<Trans>In this browser tab</Trans>}
      text={<Trans>Works while the panel is open in this tab; separate from push notifications.</Trans>}
      foot={
        <>
          <p>
            <Trans>Applies as you choose it; kept in this browser only.</Trans>
          </p>
          {on && (
            <Button variant="outline" size="sm" onClick={playAlertSound}>
              <Trans>Play the sound</Trans>
            </Button>
          )}
        </>
      }
    >
      <CheckLine
        id="tab-alerts"
        title={<Trans>Alert me while the tab is in the background</Trans>}
        hint={
          <Trans>
            A desktop notification and a short sound for new messages in conversations assigned to you or to nobody.
          </Trans>
        }
        checked={on}
        onChange={setTabAlerts}
      />
      {on && permission !== "granted" && (
        <div className="flex flex-wrap items-center gap-2 ps-6 text-[13px] text-muted-foreground">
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
    </Card>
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
