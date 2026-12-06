import { Trans } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { useUpdateBroadcast } from "@/features/broadcasts/broadcastQueries"
import { hoursInvalid, hoursOf, windowOf } from "@/features/broadcasts/hours"
import { HoursFields } from "@/features/broadcasts/HoursFields"
import { hasPace, paceInvalid, paceOf, paceTextOf } from "@/features/broadcasts/pace"
import { PaceFields } from "@/features/broadcasts/PaceFields"
import type { Broadcast } from "@/lib/api"

export function PaceDialog({ b, rate, onClose }: { b: Broadcast; rate?: number; onClose: () => void }) {
  const [none, setNone] = useState(!hasPace(b.pace))
  const [text, setText] = useState(() => paceTextOf(b.pace))
  const update = useUpdateBroadcast(b.id)
  const name = b.name
  return (
    <PanelDialog
      title={<Trans>Sending pace of “{name}”</Trans>}
      description={<Trans>Applies to the next mail.</Trans>}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          update.mutate({ pace: none ? {} : paceOf(text) }, { onSuccess: onClose })
        }}
      >
        <FieldGroup>
          <Field orientation="horizontal">
            <FieldLabel htmlFor="pace-none">
              <Trans>No limit</Trans>
            </FieldLabel>
            <Switch id="pace-none" checked={none} onCheckedChange={setNone} />
          </Field>
          {!none && <PaceFields value={text} onChange={setText} rate={rate} windowed={!!b.send_window} />}
        </FieldGroup>
        <ErrorAlert error={update.error} />
        <SubmitRow
          submit={<Trans>Save</Trans>}
          busy={update.isPending}
          ready={none || (!paceInvalid(text) && hasPace(paceOf(text)))}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}

export function HoursDialog({ b, inboxZone, onClose }: { b: Broadcast; inboxZone?: string; onClose: () => void }) {
  const [zone, setZone] = useState(b.timezone)
  const [hours, setHours] = useState(() => hoursOf(b.send_window))
  const update = useUpdateBroadcast(b.id)
  const name = b.name
  return (
    <PanelDialog
      title={<Trans>Sending hours of “{name}”</Trans>}
      description={<Trans>Applies to the next mail.</Trans>}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          update.mutate({ timezone: zone, send_window: windowOf(hours) }, { onSuccess: onClose })
        }}
      >
        <FieldGroup>
          <HoursFields zone={zone} onZone={setZone} hours={hours} onHours={setHours} inboxZone={inboxZone} />
        </FieldGroup>
        <ErrorAlert error={update.error} />
        <SubmitRow
          submit={<Trans>Save</Trans>}
          busy={update.isPending}
          ready={!hoursInvalid(hours)}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
