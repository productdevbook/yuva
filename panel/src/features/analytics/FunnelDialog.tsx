import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { SubmitRow } from "@/components/SubmitRow"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useCurrentProperty } from "@/features/analytics/current"
import { useSaveFunnel } from "@/features/analytics/queries"
import { ApiError, type AnalyticsFunnel, type AnalyticsGoal } from "@/lib/api"

export function FunnelDialog({
  funnel,
  goals,
  onClose,
  onSaved,
}: {
  funnel?: AnalyticsFunnel
  goals: AnalyticsGoal[]
  onClose: () => void
  onSaved?: (f: AnalyticsFunnel) => void
}) {
  const { t } = useLingui()
  const property = useCurrentProperty()
  const save = useSaveFunnel(property.id, funnel?.id)
  const [name, setName] = useState(funnel?.name ?? "")
  const [steps, setSteps] = useState(funnel?.steps ?? goals.slice(0, 2).map((g) => g.id))
  const taken = save.error instanceof ApiError && save.error.code === "funnel_taken"
  const move = (i: number, by: -1 | 1) => setSteps(steps.toSpliced(i, 1).toSpliced(i + by, 0, steps[i]))
  return (
    <PanelDialog title={funnel ? <Trans>Edit funnel</Trans> : <Trans>New funnel</Trans>} onClose={onClose}>
      <form
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate(
            { name: name.trim(), steps },
            {
              onSuccess: (f) => {
                onSaved?.(f)
                onClose()
              },
            }
          )
        }}
      >
        <FieldGroup>
          <Field data-invalid={taken || undefined}>
            <FieldLabel htmlFor="funnel-name">
              <Trans>Name</Trans>
            </FieldLabel>
            <Input
              id="funnel-name"
              autoFocus
              maxLength={120}
              value={name}
              aria-invalid={taken || undefined}
              placeholder={t`From pricing to signup`}
              onChange={(e) => setName(e.target.value)}
            />
            {taken && (
              <FieldError>
                <Trans>This property already has a funnel with this name.</Trans>
              </FieldError>
            )}
          </Field>
          <FieldSet>
            <FieldLegend variant="label">
              <Trans>Steps</Trans>
            </FieldLegend>
            <FieldDescription>
              <Trans>Two to eight goals, in the order visitors reach them within one visit.</Trans>
            </FieldDescription>
            <ol className="flex flex-col gap-2">
              {steps.map((id, i) => (
                <li key={i} className="flex items-center gap-1">
                  <div className="min-w-0 flex-1">
                    <PickSelect
                      label={t`Step ${i + 1}`}
                      placeholder={t`Pick a goal`}
                      value={id}
                      options={goals.map((g) => [g.id, g.name])}
                      onChange={(v) => setSteps(steps.with(i, v))}
                    />
                  </div>
                  <IconButton type="button" label={t`Move up`} disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUpIcon />
                  </IconButton>
                  <IconButton
                    type="button"
                    label={t`Move down`}
                    disabled={i === steps.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDownIcon />
                  </IconButton>
                  <IconButton
                    type="button"
                    label={t`Remove step`}
                    disabled={steps.length <= 2}
                    onClick={() => setSteps(steps.toSpliced(i, 1))}
                  >
                    <XIcon />
                  </IconButton>
                </li>
              ))}
            </ol>
            {steps.length < 8 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => setSteps([...steps, (goals.find((g) => !steps.includes(g.id)) ?? goals[0]).id])}
              >
                <PlusIcon data-icon="inline-start" />
                <Trans>Add a step</Trans>
              </Button>
            )}
          </FieldSet>
        </FieldGroup>
        {!taken && <ErrorAlert error={save.error} />}
        <SubmitRow
          submit={<Trans>Save</Trans>}
          busy={save.isPending}
          ready={!!name.trim() && steps.length >= 2 && steps.every((s) => goals.some((g) => g.id === s))}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
