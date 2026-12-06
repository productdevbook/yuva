import { ErrorLine } from "@/components/common"
import { EventsSection } from "@/features/settings/notifications/EventsSection"
import { InboxOverrides } from "@/features/settings/notifications/InboxOverrides"
import { PushSection } from "@/features/settings/notifications/PushSection"
import { TabAlertsSection } from "@/features/settings/notifications/TabAlertsSection"
import { useNotificationSettings } from "@/features/settings/notifications/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"

export function NotificationsPage() {
  const settings = useNotificationSettings()
  return (
    <SettingsPage part="notifications">
      <PushSection />
      <TabAlertsSection />
      {settings.data && (
        <>
          <EventsSection settings={settings.data} />
          <InboxOverrides settings={settings.data} />
        </>
      )}
      <ErrorLine error={settings.error} />
    </SettingsPage>
  )
}
