import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { PickField, SwitchField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import {
  DELAYS,
  EVENTS,
  fromChoice,
  inboxEvents,
  sameEvents,
  toChoice,
  useEventText,
  usePlainChoiceText,
  type Choice,
} from "@/features/settings/you/events"
import {
  useNotificationSettings,
  useSaveSettings,
  useSetInboxOverride,
} from "@/features/settings/you/notificationQueries"
import { PushDevices } from "@/features/settings/you/PushDevices"
import { notificationPermission, playAlertSound, setTabAlerts, useTabAlerts } from "@/lib/alerts"
import type { Inbox, NotificationSettings } from "@/lib/api"
import { formatDuration } from "@/lib/format"
import { useInboxes } from "@/lib/workspace"

function TabAlerts() {
  const on = useTabAlerts()
  const [permission, setPermission] = useState(notificationPermission)
  return (
    <SettingsPart title={<Trans>In this browser tab</Trans>}>
      <SwitchField
        id="tab-alerts"
        label={<Trans>Alert me while the tab is in the background</Trans>}
        hint={
          <Trans>
            A desktop notification and a short sound for new messages in conversations assigned to you or to nobody.
          </Trans>
        }
        checked={on}
        onChange={setTabAlerts}
      />
      {on && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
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
          <Button variant="outline" size="sm" onClick={playAlertSound}>
            <Trans>Play the sound</Trans>
          </Button>
        </div>
      )}
    </SettingsPart>
  )
}

function Events({ settings }: { settings: NotificationSettings }) {
  const { t, i18n } = useLingui()
  const text = useEventText()
  const save = useSaveSettings()
  const delays = [...new Set([...DELAYS, settings.email_delay_minutes])].toSorted((a, b) => a - b)
  return (
    <>
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-5 gap-y-4 text-sm">
        <span />
        <span className="text-muted-foreground">
          <Trans>Push</Trans>
        </span>
        <span className="text-muted-foreground">
          <Trans>E-mail</Trans>
        </span>
        {EVENTS.map((e) => {
          const { label, hint } = text[e]
          return (
            <div key={e} className="contents">
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">{label}</span>
                <span className="text-muted-foreground">{hint}</span>
              </span>
              {(["push", "email"] as const).map((way) => (
                <Switch
                  key={way}
                  aria-label={way === "push" ? t`Push: ${label}` : t`E-mail: ${label}`}
                  checked={settings.events[e][way]}
                  onCheckedChange={(on) => save.mutate({ events: { [e]: { ...settings.events[e], [way]: on } } })}
                />
              ))}
            </div>
          )
        })}
      </div>
      {!sameEvents(settings.events, settings.defaults) && (
        <Button variant="outline" className="self-start" onClick={() => save.mutate({ events: settings.defaults })}>
          <Trans>Reset to defaults</Trans>
        </Button>
      )}
      <PickField
        id="email-delay"
        label={<Trans>Send the e-mail after</Trans>}
        hint={<Trans>An e-mail goes out only if the conversation is still unread by then.</Trans>}
        value={String(settings.email_delay_minutes)}
        options={delays.map((m) => [String(m), formatDuration(m * 60, i18n.locale)] as const)}
        onChange={(m) => save.mutate({ email_delay_minutes: Number(m) })}
      />
      <ErrorAlert error={save.error} />
    </>
  )
}

function InboxEvents({ settings, inbox }: { settings: NotificationSettings; inbox: Inbox }) {
  const { t } = useLingui()
  const text = useEventText()
  const plain = usePlainChoiceText()
  const { put, remove } = useSetInboxOverride(inbox.id)
  const own = settings.inboxes.find((o) => o.inbox_id === inbox.id)
  const events = own?.events ?? {}
  const name = (c: Choice) => plain[c as keyof typeof plain]
  return (
    <>
      {inboxEvents(inbox).map((e) => {
        const usual = name(toChoice(settings.events[e]))
        return (
          <PickField<Choice>
            key={e}
            id={`event-${e}`}
            label={text[e].label}
            value={toChoice(events[e])}
            options={[["inherit", t`As for every inbox (${usual})`], ...(Object.entries(plain) as [Choice, string][])]}
            onChange={(choice) => {
              const next = { ...events }
              const ways = fromChoice(choice)
              if (ways) next[e] = ways
              else delete next[e]
              put.mutate(next)
            }}
          />
        )
      })}
      {own && (
        <Button variant="outline" className="self-start" disabled={remove.isPending} onClick={() => remove.mutate()}>
          <Trans>Use the settings of every inbox</Trans>
        </Button>
      )}
      <ErrorAlert error={put.error ?? remove.error} />
    </>
  )
}

function When({ settings }: { settings: NotificationSettings }) {
  const { t } = useLingui()
  const inboxes = useInboxes().data ?? []
  const [id, setId] = useState("")
  const inbox = inboxes.find((i) => i.id === id)
  const own = (i: Inbox) => settings.inboxes.some((o) => o.inbox_id === i.id)
  return (
    <SettingsPart
      title={<Trans>When to notify me</Trans>}
      text={
        <Trans>
          While your status is Away, only new messages in conversations assigned to you and new assignments notify you.
        </Trans>
      }
    >
      {inboxes.length > 1 && (
        <>
          <Choices
            label={t`Inboxes`}
            value={id ? "one" : "all"}
            options={[
              ["all", t`Every inbox`],
              ["one", t`One inbox`],
            ]}
            onChange={(v) => setId(v === "all" ? "" : (inboxes.find(own) ?? inboxes[0]).id)}
          />
          {id && (
            <PickSelect
              label={t`Inbox`}
              value={id}
              options={inboxes.map((i) => [i.id, own(i) ? `${i.name} •` : i.name])}
              onChange={setId}
            />
          )}
        </>
      )}
      {inbox ? <InboxEvents key={id} settings={settings} inbox={inbox} /> : <Events settings={settings} />}
    </SettingsPart>
  )
}

export function NotificationsPage() {
  const settings = useNotificationSettings()
  return (
    <SettingsPage part="notifications">
      <PushDevices />
      <TabAlerts />
      <Loaded query={settings}>{(data) => <When settings={data} />}</Loaded>
    </SettingsPage>
  )
}
