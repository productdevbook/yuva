import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { Field, FieldLabel } from "@/components/ui/field"
import { useAnalyticsProperties } from "@/features/analytics/properties"
import { useGoals } from "@/features/analytics/queries"
import { useUpdateBroadcast } from "@/features/broadcasts/broadcastQueries"
import type { Broadcast } from "@/lib/api"
import { useSession } from "@/lib/session"

const NONE = "none"

export function GoalPicker({ b, propertyId }: { b: Broadcast; propertyId?: string }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const properties = useAnalyticsProperties().data?.items ?? []
  const [picked, setPicked] = useState<string | null>(null)
  const property = picked ?? propertyId ?? properties[0]?.id ?? ""
  const goals = useGoals(property, !!property).data ?? []
  const update = useUpdateBroadcast(b.id)
  if (!canManage || properties.length === 0) return null
  return (
    <div className="flex max-w-160 flex-col gap-3">
      {properties.length > 1 && (
        <Field>
          <FieldLabel htmlFor="broadcast-goal-site">
            <Trans>Site</Trans>
          </FieldLabel>
          <PickSelect
            id="broadcast-goal-site"
            value={property}
            options={properties.map((p): [string, string] => [p.id, p.name])}
            onChange={setPicked}
          />
        </Field>
      )}
      <Field>
        <FieldLabel htmlFor="broadcast-goal">
          <Trans>Goal</Trans>
        </FieldLabel>
        <PickSelect
          id="broadcast-goal"
          value={b.goal_id && goals.some((g) => g.id === b.goal_id) ? b.goal_id : NONE}
          disabled={update.isPending}
          options={[[NONE, t`No goal`], ...goals.map((g): [string, string] => [g.id, g.name])]}
          onChange={(v) => update.mutate({ goal_id: v === NONE ? null : v })}
        />
      </Field>
      <ErrorAlert error={update.error} />
    </div>
  )
}
