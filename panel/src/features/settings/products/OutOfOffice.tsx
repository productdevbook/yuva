import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { Facts } from "@/components/Facts"
import { CheckLine } from "@/components/SettingsBlocks"
import { Card, SaveCard } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { FieldDescription, FieldError } from "@/components/ui/field"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { useNow } from "@/hooks/use-now"
import { api, unwrap, type Inbox, type OutOfOffice, type OutOfOfficeInput } from "@/lib/api"
import { keys } from "@/lib/keys"
import { absenceDays, isRunning, writesMailbox } from "@/lib/mailbox"
import { useMyZone } from "@/lib/me"
import { useSession } from "@/lib/session"
import { addDays, dayLabel, localParts, localToInstant, zoneLabel } from "@/lib/zones"

type Draft = { on: boolean; from: string; to: string; subject: string; body: string }

function absenceOf({ starts_at, ends_at }: OutOfOffice) {
  return starts_at && ends_at ? { starts_at, ends_at } : undefined
}

function isOver(saved: OutOfOffice, now: number) {
  return !saved.ends_at || Date.parse(saved.ends_at) <= now
}

function draftOf(saved: OutOfOffice, zone: string, now: number): Draft {
  const absence = absenceOf(saved)
  const over = isOver(saved, now)
  const today = localParts(zone, new Date(now)).date
  const days = absence && !over ? absenceDays(absence, zone) : { first: today, last: addDays(today, 6) }
  return {
    on: saved.enabled && !over,
    from: days.first,
    to: days.last,
    subject: saved.subject ?? "",
    body: saved.body,
  }
}

function instantsOf(d: Draft, base: Draft, saved: OutOfOffice, zone: string, now: number) {
  if (!d.from || !d.to) return undefined
  const kept = isOver(saved, now) ? undefined : absenceOf(saved)
  // An absence is its starts_at, so a day nobody changed keeps its saved moment even in another time zone.
  const starts = kept && d.from === base.from ? kept.starts_at : localToInstant(`${d.from}T00:00`, zone)?.toISOString()
  const ends =
    kept && d.to === base.to ? kept.ends_at : localToInstant(`${addDays(d.to, 1)}T00:00`, zone)?.toISOString()
  return starts && ends ? { starts_at: starts, ends_at: ends } : undefined
}

function StateBadge({ saved, zone, now }: { saved: OutOfOffice; zone: string; now: number }) {
  const { i18n } = useLingui()
  const absence = absenceOf(saved)
  if (!absence || !saved.enabled || isOver(saved, now))
    return (
      <Badge variant="outline">
        <Trans>Off</Trans>
      </Badge>
    )
  const { first, last } = absenceDays(absence, zone)
  const start = dayLabel(first, i18n.locale)
  const end = dayLabel(last, i18n.locale)
  return (
    <Badge variant="outline">
      {isRunning(absence, now) ? <Trans>On until {end}</Trans> : <Trans>Starts on {start}</Trans>}
    </Badge>
  )
}

type Props = { inbox: Inbox; saved: OutOfOffice }

function ReadOnly({ inbox, saved }: Props) {
  const { t, i18n } = useLingui()
  const zone = useMyZone()
  const now = useNow(60_000)
  const absence = absenceOf(saved)
  const name = inbox.name
  const days = absence && absenceDays(absence, zone)
  const rows: [string, React.ReactNode][] = days
    ? [
        [t`First day`, dayLabel(days.first, i18n.locale)],
        [t`Last day`, dayLabel(days.last, i18n.locale)],
        ...(saved.subject ? [[t`Subject`, saved.subject] as [string, React.ReactNode]] : []),
        [
          t`Message`,
          <span key="body" className="whitespace-pre-wrap" dir="auto">
            {saved.body || "–"}
          </span>,
        ],
      ]
    : []
  return (
    <Card
      title={<Trans>Out of office</Trans>}
      badge={<StateBadge saved={saved} zone={zone} now={now} />}
      text={<Trans>The owner of {name} and delegates who may send change this message.</Trans>}
    >
      {rows.length > 0 && <Facts rows={rows} />}
    </Card>
  )
}

function Form({ inbox, saved }: Props) {
  const { i18n } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const zone = useMyZone()
  const now = useNow(60_000)
  const [draft, setDraft] = useState<Draft | null>(null)
  const base = draftOf(saved, zone, now)
  const d = draft ?? base
  const name = inbox.name
  const put = useChange(
    (body: OutOfOfficeInput) =>
      unwrap(api.PUT("/v1/inboxes/{inboxId}/out-of-office", { params: { path: { inboxId: inbox.id } }, body })),
    keys.inboxes(ws)
  )
  const set = (change: Partial<Draft>) => setDraft({ ...d, ...change })
  const instants = instantsOf(d, base, saved, zone, now)
  const backwards = !!d.from && !!d.to && d.to < d.from
  const passed = !!instants && !backwards && Date.parse(instants.ends_at) <= now
  const body = d.body.trim()
  const subject = d.subject.trim()
  const changed = d.on ? JSON.stringify(d) !== JSON.stringify(base) : base.on
  const ready = !d.on || (!!instants && !backwards && !passed && !!body)
  const zoneName = zoneLabel(zone, new Date(now), i18n.locale)
  const onSave = () => {
    const off = absenceOf(saved)
    const input: OutOfOfficeInput | undefined = d.on
      ? instants && { enabled: true, ...instants, subject: subject || undefined, body }
      : off && { enabled: false, ...off, subject: saved.subject, body: saved.body }
    if (!input) return
    put.mutate(input, {
      onSuccess: (data) => {
        qc.setQueryData(keys.outOfOffice(ws, inbox.id), data)
        setDraft(null)
      },
    })
  }
  return (
    <SaveCard
      title={<Trans>Out of office</Trans>}
      badge={<StateBadge saved={saved} zone={zone} now={now} />}
      text={<Trans>Answers mail that people send to {name} while its owner is away.</Trans>}
      note={<Trans>Newsletters, automatic mail and spam are never answered.</Trans>}
      changed={changed}
      ready={ready}
      saving={put.isPending}
      error={put.error}
      onCancel={() => {
        put.reset()
        setDraft(null)
      }}
      onSave={onSave}
    >
      <CheckLine
        id="away-on"
        title={<Trans>Answer while away</Trans>}
        hint={<Trans>Each sender gets the message once per absence.</Trans>}
        checked={d.on}
        onChange={(on) => set({ on })}
      />
      {d.on && (
        <>
          <div className="flex flex-col gap-2">
            <div className="grid gap-3 sm:max-w-md sm:grid-cols-2">
              <TextField
                id="away-from"
                type="date"
                label={<Trans>First day</Trans>}
                value={d.from}
                onChange={(from) => set({ from })}
              />
              <TextField
                id="away-to"
                type="date"
                label={<Trans>Last day</Trans>}
                min={d.from}
                value={d.to}
                aria-describedby="away-days"
                onChange={(to) => set({ to })}
              />
            </div>
            <div id="away-days">
              {!instants ? (
                <FieldError>
                  <Trans>Pick the first and the last day.</Trans>
                </FieldError>
              ) : backwards ? (
                <FieldError>
                  <Trans>The last day is before the first day.</Trans>
                </FieldError>
              ) : passed ? (
                <FieldError>
                  <Trans>The last day has already passed.</Trans>
                </FieldError>
              ) : (
                <FieldDescription>
                  <Trans>Both days count in full, in the time zone {zoneName}.</Trans>
                </FieldDescription>
              )}
            </div>
          </div>
          <TextField
            id="away-subject"
            label={<Trans>Subject (optional)</Trans>}
            hint={<Trans>Without one, the answer takes the subject of the mail it answers.</Trans>}
            maxLength={200}
            value={d.subject}
            onChange={(subject) => set({ subject })}
          />
          <AreaField
            id="away-body"
            label={<Trans>Message</Trans>}
            error={!body && base.body && <Trans>Write the message people get.</Trans>}
            hint={<Trans>Write the message people get.</Trans>}
            rows={6}
            maxLength={5000}
            dir="auto"
            value={d.body}
            onChange={(body) => set({ body })}
          />
        </>
      )}
    </SaveCard>
  )
}

export function OutOfOfficeCard({ inbox }: { inbox: Inbox }) {
  const { workspaceId: ws } = useSession()
  const query = useQuery({
    queryKey: keys.outOfOffice(ws, inbox.id),
    queryFn: () => unwrap(api.GET("/v1/inboxes/{inboxId}/out-of-office", { params: { path: { inboxId: inbox.id } } })),
  })
  return (
    <Loaded query={query}>
      {(saved) =>
        writesMailbox(inbox) ? <Form inbox={inbox} saved={saved} /> : <ReadOnly inbox={inbox} saved={saved} />
      }
    </Loaded>
  )
}
