import { useLingui } from "@lingui/react/macro"

import { PropertyRow, PropertyGroup } from "@/components/common/PropertiesPanel"
import { formatShort } from "@/components/common/text"
import { senderState, useBroadcastsStatus, useNumber, useSenderText } from "@/features/broadcasts/BroadcastParts"
import { usePaceSummary } from "@/features/broadcasts/Pace"
import { listLink, useInboxChannels, useLists } from "@/features/broadcasts/queries"
import { designLink, useDesign } from "@/features/designs/queries"
import { channelLink, useDeliverability } from "@/features/settings/channels/email/deliverability"
import { icons, useLines } from "@/features/settings/channels/email/Deliverability"
import type { Broadcast, DeliverabilityCheck } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useMemberMap } from "@/lib/workspace"
import { wallClock, zoneCity, zoneLabel, zonedDateTime } from "@/lib/zones"

function CheckLines({ check }: { check: DeliverabilityCheck }) {
  const lines = useLines(check)
  return lines.map((l) => (
    <PropertyRow
      key={l.key}
      label={l.title}
      title={l.text}
      value={
        <span className="inline-flex items-center gap-1.5" data-tone={l.tone}>
          {icons[l.tone]}
          <span className="truncate">{l.text}</span>
        </span>
      }
    />
  ))
}

export function SenderSection({ inboxId, channelId }: { inboxId: string; channelId?: string }) {
  const { t } = useLingui()
  const stateText = useSenderText()
  const channel = useInboxChannels(inboxId).data?.find((c) => c.id === channelId)
  const check = useDeliverability(channel?.email?.smtp ? channelId : undefined).data
  const state = channel ? senderState(channel) : null
  const address = channel?.email?.from_address || channel?.email?.address
  return (
    <PropertyGroup title={t`Sends from`} testId="broadcast-info-sender">
      {!channel ? (
        <PropertyRow label={t`Sender`} value={t`No channel yet`} tone="warn" />
      ) : (
        <>
          {address && (
            <PropertyRow
              label={t`Address`}
              title={address}
              value={
                <span className="font-mono text-caption" dir="ltr">
                  {address}
                </span>
              }
            />
          )}
          {state && <PropertyRow label={t`Sender`} value={stateText[state]} tone={state === "ready" ? "ok" : "warn"} />}
          {check ? (
            <CheckLines check={check} />
          ) : (
            check === null && (
              <PropertyRow
                label={t`Deliverability`}
                value={t`Run a check`}
                tone="warn"
                to={channelLink(inboxId, channel.id, "deliverability")}
              />
            )
          )}
        </>
      )}
    </PropertyGroup>
  )
}

export function AudienceSection({ b, recipients }: { b: Broadcast; recipients?: number }) {
  const { t } = useLingui()
  const num = useNumber()
  const { canManage } = useSession()
  const open = useLists(b.inbox_id, false)
  const archived = useLists(b.inbox_id, true)
  const lists = new Map(
    [...(open.data?.pages ?? []), ...(archived.data?.pages ?? [])].flatMap((p) => p.items).map((l) => [l.id, l])
  )
  const design = useDesign(b.design_id ?? "").data
  const people = recipients ?? b.counts.recipients
  return (
    <PropertyGroup title={b.kind === "triggered" ? t`Who gets it` : t`Audience`} testId="broadcast-info-audience">
      {b.audience.list_ids.map((id) => {
        const l = lists.get(id)
        return (
          <PropertyRow
            key={id}
            label={l?.name ?? "…"}
            value={l ? num(l.counts.subscribed) : ""}
            to={listLink(id)}
            testId="broadcast-info-list"
          />
        )
      })}
      {people > 0 && <PropertyRow label={t`Recipients`} value={num(people)} />}
      {b.audience.conditions.length > 0 && (
        <PropertyRow label={t`Conditions`} value={num(b.audience.conditions.length)} />
      )}
      {b.audience.locales.length > 0 && <PropertyRow label={t`Languages`} value={b.audience.locales.join(", ")} />}
      <PropertyRow
        label={t`Design`}
        value={design?.name ?? (b.design_id ? "…" : undefined)}
        to={canManage && b.design_id ? designLink(b.design_id) : undefined}
      />
    </PropertyGroup>
  )
}

export function ApprovalSection({ b }: { b: Broadcast }) {
  const { t, i18n } = useLingui()
  const status = useBroadcastsStatus()
  const members = useMemberMap()
  const by = b.scheduled_by ? members.get(b.scheduled_by) : undefined
  const author = b.created_by ? members.get(b.created_by) : undefined
  const permission =
    status?.mode === "off"
      ? { value: t`Turned off`, tone: "bad" as const }
      : status?.status === "suspended"
        ? { value: t`Suspended`, tone: "bad" as const }
        : status?.status === "approval_required" || status?.status === "approval_requested"
          ? { value: t`Waiting for approval`, tone: "warn" as const }
          : { value: t`Allowed`, tone: "ok" as const }
  return (
    <PropertyGroup title={t`Permission to send`} testId="broadcast-info-approval">
      <PropertyRow label={t`Workspace`} value={permission.value} tone={permission.tone} />
      {author && (
        <PropertyRow
          label={t`Created by`}
          value={author.name || author.email}
          title={[author.name, author.email].filter(Boolean).join(" · ")}
        />
      )}
      {by ? (
        <PropertyRow label={t`Scheduled by`} value={by.name || by.email} />
      ) : (
        b.scheduled_by_api_key && <PropertyRow label={t`Scheduled by`} value={t`An API key or assistant`} />
      )}
      <PropertyRow label={t`Last test`} value={b.last_test_at ? formatShort(b.last_test_at, i18n.locale) : t`Never`} />
    </PropertyGroup>
  )
}

export function ScheduleSection({ b, onPace, onHours }: { b: Broadcast; onPace?: () => void; onHours?: () => void }) {
  const { t, i18n } = useLingui()
  const paceSummary = usePaceSummary()
  const stamp = (iso: string) =>
    `${zonedDateTime(iso, b.timezone, i18n.locale)} ${zoneLabel(b.timezone, new Date(iso), i18n.locale)}`
  const hours = b.send_window
    ? `${wallClock(b.send_window.start, i18n.locale)}–${wallClock(b.send_window.end, i18n.locale)} ${zoneCity(b.timezone)}`
    : t`Any time`
  return (
    <PropertyGroup title={t`Sending`} testId="broadcast-info-schedule">
      {b.scheduled_at && !b.started_at && <PropertyRow label={t`Sends on`} value={stamp(b.scheduled_at)} />}
      {b.started_at && <PropertyRow label={t`Started`} value={stamp(b.started_at)} />}
      {b.finished_at && <PropertyRow label={t`Finished`} value={stamp(b.finished_at)} />}
      <PropertyRow label={t`Sending pace`} value={paceSummary(b.pace)} onClick={onPace} testId="broadcast-info-pace" />
      <PropertyRow label={t`Sending hours`} value={hours} onClick={onHours} testId="broadcast-info-hours" />
      <PropertyRow
        label={t`Time zone`}
        value={zoneLabel(b.timezone, new Date(b.scheduled_at ?? b.started_at ?? b.updated_at), i18n.locale)}
      />
    </PropertyGroup>
  )
}
