import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Card, SaveCard } from "@/components/SettingsCard"
import { Segments } from "@/components/SettingsBlocks"
import { MailPreview } from "@/features/settings/you/NotificationPreviews"
import { PickField } from "@/features/settings/inputs"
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
import { useSaveSettings, useSetInboxOverride } from "@/features/settings/you/notificationQueries"
import type { Inbox, NotificationEvents, NotificationSettings } from "@/lib/api"
import { formatDuration } from "@/lib/format"
import { useInboxes } from "@/lib/workspace"

function Scope({
  settings,
  id,
  onChange,
}: {
  settings: NotificationSettings
  id: string
  onChange: (id: string) => void
}) {
  const { t } = useLingui()
  const inboxes = useInboxes().data ?? []
  const own = (i: Inbox) => settings.inboxes.some((o) => o.inbox_id === i.id)
  if (inboxes.length < 2) return null
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segments
        label={t`Products`}
        value={id ? "one" : "all"}
        options={[
          ["all", t`All products`],
          ["one", t`One product`],
        ]}
        onChange={(v) => onChange(v === "all" ? "" : (inboxes.find(own) ?? inboxes[0]).id)}
      />
      {id && (
        <div className="w-56 max-w-full">
          <PickSelect
            label={t`Product`}
            value={id}
            options={inboxes.map((i) => [i.id, own(i) ? `${i.name} •` : i.name])}
            onChange={onChange}
          />
        </div>
      )}
    </div>
  )
}

const away = (
  <Trans>
    While your status is Away, only what is yours reaches you: conversations assigned to you, assignments and mentions.
  </Trans>
)

function AllEvents({ settings, scope }: { settings: NotificationSettings; scope: React.ReactNode }) {
  const { t, i18n } = useLingui()
  const text = useEventText()
  const save = useSaveSettings()
  const [events, setEvents] = useState<NotificationEvents>(settings.events)
  const [delay, setDelay] = useState(settings.email_delay_minutes)
  const delays = [...new Set([...DELAYS, delay])].toSorted((a, b) => a - b)
  const changed = !sameEvents(events, settings.events) || delay !== settings.email_delay_minutes
  return (
    <SaveCard
      title={<Trans>When to notify me</Trans>}
      text={away}
      preview={<MailPreview />}
      changed={changed}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate({ events, email_delay_minutes: delay })}
      onCancel={
        changed
          ? () => {
              setEvents(settings.events)
              setDelay(settings.email_delay_minutes)
            }
          : undefined
      }
      extra={
        !sameEvents(events, settings.defaults) && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setEvents(settings.defaults)}>
            <Trans>Back to defaults</Trans>
          </Button>
        )
      }
      rows={
        <div className="border-t">
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 px-4 text-sm sm:gap-x-6 sm:px-[18px]">
            <span className="py-2 text-xs font-medium text-muted-foreground">
              <Trans>Event</Trans>
            </span>
            <span className="w-12 py-2 text-center text-xs font-medium text-muted-foreground">
              <Trans>Push</Trans>
            </span>
            <span className="w-12 py-2 text-center text-xs font-medium text-muted-foreground">
              <Trans>E-mail</Trans>
            </span>
            {EVENTS.map((e) => {
              const { label, hint } = text[e]
              return (
                <div key={e} className="contents">
                  <span className="flex min-w-0 flex-col border-t py-2.5">
                    <span>{label}</span>
                    <span className="text-[13px] text-muted-foreground">{hint}</span>
                  </span>
                  {(["push", "email"] as const).map((way) => (
                    <span key={way} className="flex h-full w-12 items-center justify-center border-t">
                      <Switch
                        aria-label={way === "push" ? t`Push: ${label}` : t`E-mail: ${label}`}
                        checked={events[e][way]}
                        onCheckedChange={(on) => setEvents({ ...events, [e]: { ...events[e], [way]: on } })}
                      />
                    </span>
                  ))}
                </div>
              )
            })}
          </div>
          <div className="flex flex-col gap-1 border-t px-4 py-3 sm:px-[18px]">
            <PickField
              id="email-delay"
              label={<Trans>E-mail delay</Trans>}
              hint={
                <Trans>
                  It goes out only if the conversation is still unread by then. Missed reply times, scheduled mail and
                  mail filters do not wait.
                </Trans>
              }
              value={String(delay)}
              options={delays.map((m) => [String(m), formatDuration(m * 60, i18n.locale)] as const)}
              onChange={(m) => setDelay(Number(m))}
            />
          </div>
        </div>
      }
    >
      {scope}
    </SaveCard>
  )
}

function InboxEvents({
  settings,
  inbox,
  scope,
}: {
  settings: NotificationSettings
  inbox: Inbox
  scope: React.ReactNode
}) {
  const { t } = useLingui()
  const text = useEventText()
  const plain = usePlainChoiceText()
  const { put, remove } = useSetInboxOverride(inbox.id)
  const own = settings.inboxes.find((o) => o.inbox_id === inbox.id)
  const events = own?.events ?? {}
  const name = (c: Choice) => plain[c as keyof typeof plain]
  return (
    <Card
      title={<Trans>When to notify me</Trans>}
      text={away}
      foot={
        <>
          <p>
            <Trans>Each choice applies at once, for this product only.</Trans>
          </p>
          {own && (
            <Button variant="outline" size="sm" disabled={remove.isPending} onClick={() => remove.mutate()}>
              <Trans>Use the settings of all products</Trans>
            </Button>
          )}
        </>
      }
    >
      {scope}
      <div className="flex max-w-[400px] flex-col gap-4">
        {inboxEvents(inbox).map((e) => {
          const usual = name(toChoice(settings.events[e]))
          return (
            <PickField<Choice>
              key={e}
              id={`event-${e}`}
              label={text[e].label}
              value={toChoice(events[e])}
              options={[
                ["inherit", t`As for all products (${usual})`],
                ...(Object.entries(plain) as [Choice, string][]),
              ]}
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
      </div>
      <ErrorAlert error={put.error ?? remove.error} />
    </Card>
  )
}

export function When({ settings }: { settings: NotificationSettings }) {
  const inboxes = useInboxes().data ?? []
  const [id, setId] = useState("")
  const inbox = inboxes.find((i) => i.id === id)
  const scope = <Scope settings={settings} id={id} onChange={setId} />
  return inbox ? (
    <InboxEvents key={id} settings={settings} inbox={inbox} scope={scope} />
  ) : (
    <AllEvents key={JSON.stringify(settings.events) + settings.email_delay_minutes} settings={settings} scope={scope} />
  )
}
