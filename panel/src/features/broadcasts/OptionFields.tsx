import { Trans, useLingui } from "@lingui/react/macro"

import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { hoursInvalid, windowOf } from "@/features/broadcasts/hours"
import { GoalPicker } from "@/features/broadcasts/GoalPicker"
import { HoursFields } from "@/features/broadcasts/HoursFields"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { hasPace, paceInvalid, paceOf, paceTextOf } from "@/features/broadcasts/pace"
import { PaceFields } from "@/features/broadcasts/PaceFields"
import type { Editing } from "@/features/broadcasts/useDraftEditing"
import type { BroadcastReview } from "@/lib/api"
import { formatDuration } from "@/lib/format"
import { useInboxes } from "@/lib/workspace"

const CAMPAIGN = /^[a-z0-9][a-z0-9_.-]*$/

function Option({
  id,
  title,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string
  title: React.ReactNode
  hint: React.ReactNode
  checked: boolean
  disabled: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor={id}>{title}</FieldLabel>
        <FieldDescription>{hint}</FieldDescription>
      </FieldContent>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </Field>
  )
}

function Campaign({ edit }: { edit: Editing }) {
  const { d, set, locked } = edit
  const bad = !CAMPAIGN.test(d.utm_campaign)
  return (
    <Field data-invalid={bad || undefined}>
      <FieldLabel htmlFor="broadcast-campaign">
        <Trans>Campaign name</Trans>
      </FieldLabel>
      <Input
        id="broadcast-campaign"
        dir="ltr"
        value={d.utm_campaign}
        maxLength={100}
        disabled={locked("utm")}
        aria-invalid={bad || undefined}
        onChange={(e) => {
          const utm_campaign = e.target.value.toLowerCase().replace(/\s+/g, "-")
          set({ utm_campaign }, CAMPAIGN.test(utm_campaign) ? { utm_campaign } : {})
        }}
      />
      {bad ? (
        <FieldError>
          <Trans>Use lowercase letters, digits, dashes, underscores and dots, starting with a letter or digit.</Trans>
        </FieldError>
      ) : (
        <FieldDescription>
          <Trans>Lowercase letters, digits, dashes, underscores and dots. Fixed once the broadcast is sent.</Trans>
        </FieldDescription>
      )}
    </Field>
  )
}

export function OptionFields({ edit, review }: { edit: Editing; review: BroadcastReview | undefined }) {
  const { i18n } = useLingui()
  const { b, d, set, locked } = edit
  const inboxZone = useInboxes().data?.find((i) => i.id === b.inbox_id)?.timezone
  const rate = useInboxChannels(b.inbox_id).data?.find((c) => c.id === d.channel_id)?.email?.broadcast_rate
  const seconds = hasPace(paceOf(d.pace)) ? review?.duration_seconds : undefined
  const duration = seconds === undefined ? "" : formatDuration(seconds, i18n.locale)
  const draft = b.state === "draft"
  return (
    <>
      <Option
        id="broadcast-clicks"
        title={<Trans>Count clicks</Trans>}
        hint={
          <Trans>
            Off by default. When on, every link goes through this server’s link domain first, so the report can count
            who opened which link. Clicks are approximate: security scanners that open every link are left out. Yuva
            never counts opens.
          </Trans>
        }
        checked={d.click_tracking}
        disabled={locked("clicks") || (!draft && b.state !== "paused" && !d.click_tracking)}
        onChange={(on) => set({ click_tracking: on }, { click_tracking: on }, 0)}
      />
      <Option
        id="broadcast-utm"
        title={<Trans>Campaign in links</Trans>}
        hint={
          <Trans>
            On by default. Links to your sites get utm_source=newsletter, utm_medium=email and the campaign name, so
            Analytics shows the visits this broadcast brings. Links with their own utm_ parameters keep them.
          </Trans>
        }
        checked={d.utm}
        disabled={locked("utm")}
        onChange={(on) => set({ utm: on }, { utm: on }, 0)}
      />
      {d.utm && <Campaign edit={edit} />}
      {d.utm && b.kind === "once" && <GoalPicker b={b} propertyId={undefined} />}
      <div id="broadcast-pace">
        <Option
          id="broadcast-pace-on"
          title={<Trans>Limit the pace</Trans>}
          hint={
            <Trans>
              Off sends as fast as the channel and the workspace’s daily limit allow. On spreads the mails evenly, so no
              60 minutes, 24 hours or 30 days get more than you set.
            </Trans>
          }
          checked={d.pace_on}
          disabled={locked("pace")}
          onChange={(on) =>
            on ? set({ pace_on: true }) : set({ pace_on: false, pace: paceTextOf(undefined) }, { pace: {} }, 0)
          }
        />
      </div>
      {d.pace_on && (
        <>
          <PaceFields
            value={d.pace}
            disabled={locked("pace")}
            windowed={d.hours.on}
            rate={rate}
            onChange={(pace) =>
              set({ pace }, paceInvalid(pace) || !hasPace(paceOf(pace)) ? {} : { pace: paceOf(pace) })
            }
          />
          {duration && (
            <FieldDescription>
              <Trans>At this pace, sending takes about {duration}.</Trans>
            </FieldDescription>
          )}
        </>
      )}
      <div id="broadcast-hours" className="contents">
        <HoursFields
          zone={d.timezone}
          onZone={(timezone) => set({ timezone }, { timezone })}
          hours={d.hours}
          onHours={(hours) => set({ hours }, hoursInvalid(hours) ? {} : { send_window: windowOf(hours) })}
          disabled={locked("hours")}
          inboxZone={inboxZone}
          days={Math.ceil((review?.days ?? 1) + 7)}
        />
      </div>
    </>
  )
}
