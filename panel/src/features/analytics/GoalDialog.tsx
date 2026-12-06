import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useCurrentProperty } from "@/features/analytics/current"
import { useAnalytics, useSaveGoal } from "@/features/analytics/queries"
import { useView } from "@/features/analytics/state"
import { OTHER } from "@/features/analytics/text"
import { ApiError, type AnalyticsGoal, type AnalyticsGoalCreate, type AnalyticsGoalKind } from "@/lib/api"

function useEventNames(propertyId: string, enabled: boolean) {
  const { view } = useView()
  const q = useAnalytics(
    propertyId,
    { metrics: ["events"], dimensions: ["event"], range: view.range, limit: 100 },
    enabled
  )
  return (q.data?.rows ?? []).map((r) => r.dimensions[0] ?? "").filter((v) => v && v !== OTHER)
}

function TextField({
  id,
  label,
  hint,
  ...input
}: { id: string; label: React.ReactNode; hint?: React.ReactNode } & React.ComponentProps<typeof Input>) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} {...input} />
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  )
}

export function GoalDialog({ goal, onClose }: { goal?: AnalyticsGoal; onClose: () => void }) {
  const { t } = useLingui()
  const property = useCurrentProperty()
  const save = useSaveGoal(property.id, goal?.id)
  const [name, setName] = useState(goal?.name ?? "")
  const [kind, setKind] = useState<AnalyticsGoalKind>(goal?.kind ?? "pageview")
  const [path, setPath] = useState(goal?.path_pattern ?? "")
  const [event, setEvent] = useState(goal?.event_name ?? "")
  const [propKey, setPropKey] = useState(goal?.prop_key ?? "")
  const [propValue, setPropValue] = useState(goal?.prop_value ?? "")
  const [pct, setPct] = useState(String(goal?.scroll_pct ?? 75))
  const events = useEventNames(property.id, kind === "event")
  const scroll = Number(pct)
  const depthOk = kind !== "scroll" || (Number.isInteger(scroll) && scroll >= 1 && scroll <= 100)
  const valid = !!name.trim() && (kind === "event" ? !!event.trim() : path.trim().startsWith("/") && depthOk)
  const taken = save.error instanceof ApiError && save.error.code === "goal_taken"
  const body = (): AnalyticsGoalCreate => {
    const base = { name: name.trim(), kind }
    if (kind !== "event")
      return { ...base, path_pattern: path.trim(), ...(kind === "scroll" ? { scroll_pct: scroll } : {}) }
    const prop = propKey.trim()
    return { ...base, event_name: event.trim(), ...(prop ? { prop_key: prop, prop_value: propValue } : {}) }
  }
  return (
    <PanelDialog
      title={goal ? <Trans>Edit goal</Trans> : <Trans>New goal</Trans>}
      description={
        goal ? (
          <Trans>A changed goal is counted again over the days the detailed records are kept.</Trans>
        ) : (
          <Trans>A new goal also counts the days the detailed records are kept, not only from today.</Trans>
        )
      }
      onClose={onClose}
    >
      <form
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate(body(), { onSuccess: onClose })
        }}
      >
        <FieldGroup>
          <Field data-invalid={taken || undefined}>
            <FieldLabel htmlFor="goal-name">
              <Trans>Name</Trans>
            </FieldLabel>
            <Input
              id="goal-name"
              autoFocus
              maxLength={120}
              value={name}
              aria-invalid={taken || undefined}
              placeholder={t`Signed up`}
              onChange={(e) => setName(e.target.value)}
            />
            {taken && (
              <FieldError>
                <Trans>This property already has a goal with this name.</Trans>
              </FieldError>
            )}
          </Field>
          <Choices
            label={t`Reached when a visitor`}
            value={kind}
            onChange={setKind}
            options={[
              ["pageview", t`Views a page`],
              ["event", t`Sends an event`],
              ["scroll", t`Scrolls`],
            ]}
          />
          {kind === "event" ? (
            <>
              <TextField
                id="goal-event"
                label={<Trans>Event</Trans>}
                hint={<Trans>The name given to track(), or outbound_click, file_download, not_found, chat_open.</Trans>}
                dir="ltr"
                list="goal-events"
                maxLength={120}
                value={event}
                placeholder="Signup"
                onChange={(e) => setEvent(e.target.value)}
              />
              <datalist id="goal-events">
                {events.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  id="goal-prop"
                  label={<Trans>Only with prop</Trans>}
                  dir="ltr"
                  maxLength={300}
                  value={propKey}
                  placeholder="plan"
                  onChange={(e) => setPropKey(e.target.value)}
                />
                <TextField
                  id="goal-value"
                  label={<Trans>equal to</Trans>}
                  dir="auto"
                  maxLength={2000}
                  value={propValue}
                  disabled={!propKey.trim()}
                  placeholder="pro"
                  onChange={(e) => setPropValue(e.target.value)}
                />
              </div>
            </>
          ) : (
            <TextField
              id="goal-path"
              label={<Trans>Page</Trans>}
              hint={<Trans>A path. * stands for one part of it, ** for any number of them.</Trans>}
              dir="ltr"
              maxLength={300}
              value={path}
              placeholder={kind === "scroll" ? "/blog/**" : "/thanks"}
              onChange={(e) => setPath(e.target.value)}
            />
          )}
          {kind === "scroll" && (
            <TextField
              id="goal-depth"
              label={<Trans>Depth in %</Trans>}
              type="number"
              min={1}
              max={100}
              value={pct}
              onChange={(e) => setPct(e.target.value)}
            />
          )}
        </FieldGroup>
        {!taken && <ErrorAlert error={save.error} />}
        <SubmitRow submit={<Trans>Save</Trans>} busy={save.isPending} ready={valid} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}
