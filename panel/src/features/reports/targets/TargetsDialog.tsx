import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { useSaveTargets, useTargetList } from "@/features/reports/targets/queries"
import {
  isShare,
  TARGET_METRICS,
  useGoalText,
  type ReportTarget,
  type TargetMetric,
} from "@/features/reports/targets/targets"
import { toast } from "@/lib/toast"
import { useProducts } from "@/lib/products"
import { isSupport } from "@/lib/workspace"

type Entry = { value: string; hours: boolean }
type Form = Record<TargetMetric, Entry>

const ALL = "all"

function formOf(items: ReportTarget[], scope: string): Form {
  const own = items.filter((x) => (x.inbox_id ?? ALL) === scope)
  return Object.fromEntries(
    TARGET_METRICS.map((m) => {
      const v = own.find((x) => x.metric === m)?.value
      if (v === undefined) return [m, { value: "", hours: false }]
      if (isShare(m)) return [m, { value: String(v / 10), hours: false }]
      const minutes = Math.round(v / 60)
      const hours = minutes >= 60 && minutes % 60 === 0
      return [m, { value: String(hours ? minutes / 60 : minutes), hours }]
    })
  ) as Form
}

function valueOf(metric: TargetMetric, { value, hours }: Entry) {
  if (!value.trim()) return undefined
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return NaN
  if (isShare(metric)) return n > 100 ? NaN : Math.max(1, Math.round(n * 10))
  return Math.round(n * (hours ? 3600 : 60))
}

function Row({ metric, entry, onChange }: { metric: TargetMetric; entry: Entry; onChange: (next: Entry) => void }) {
  const { t } = useLingui()
  const { names } = useGoalText()
  const id = `target-${metric}`
  const bad = Number.isNaN(valueOf(metric, entry))
  return (
    <Field data-invalid={bad || undefined} orientation="responsive">
      <FieldLabel htmlFor={id}>{names[metric]}</FieldLabel>
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-sm text-muted-foreground">
          {isShare(metric) ? <Trans>at least</Trans> : <Trans>at most</Trans>}
        </span>
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          max={isShare(metric) ? 100 : undefined}
          step="any"
          className="w-20"
          placeholder={t`None`}
          aria-invalid={bad || undefined}
          value={entry.value}
          onChange={(e) => onChange({ ...entry, value: e.target.value })}
        />
        {isShare(metric) ? (
          <span className="w-28 text-sm text-muted-foreground">%</span>
        ) : (
          <div className="w-28">
            <PickSelect
              label={t`Unit`}
              value={entry.hours ? "hours" : "minutes"}
              options={[
                ["minutes", t`minutes`],
                ["hours", t`hours`],
              ]}
              onChange={(unit) => onChange({ ...entry, hours: unit === "hours" })}
            />
          </div>
        )}
      </div>
    </Field>
  )
}

function Editor({ items, start, onClose }: { items: ReportTarget[]; start: string; onClose: () => void }) {
  const { t } = useLingui()
  const products = (useProducts() ?? []).filter((p) => isSupport(p.inbox))
  const [scope, setScope] = useState(products.some((p) => p.id === start) ? start : ALL)
  const [form, setForm] = useState(() => formOf(items, scope))
  const save = useSaveTargets()
  const values = TARGET_METRICS.map((metric) => ({ metric, value: valueOf(metric, form[metric]) }))
  const valid = values.every((x) => !Number.isNaN(x.value))
  const pick = (next: string) => {
    setScope(next)
    setForm(formOf(items, next))
    save.reset()
  }
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        save.mutate(
          {
            inbox_id: scope === ALL ? null : scope,
            targets: values.flatMap((x) => (x.value === undefined ? [] : [{ metric: x.metric, value: x.value }])),
          },
          {
            onSuccess: () => {
              toast(t`Targets saved`)
              onClose()
            },
          }
        )
      }}
    >
      <FieldGroup>
        {products.length > 0 && (
          <Field>
            <FieldLabel>
              <Trans>For</Trans>
            </FieldLabel>
            <PickSelect
              label={t`For`}
              value={scope}
              options={[[ALL, t`All products`], ...products.map((p) => [p.id, p.inbox.name] as [string, string])]}
              onChange={pick}
            />
            <FieldDescription>
              {scope === ALL ? (
                <Trans>These apply to every product that has no target of its own for the figure.</Trans>
              ) : (
                <Trans>A figure left empty here follows the target for all products.</Trans>
              )}
            </FieldDescription>
          </Field>
        )}
        {TARGET_METRICS.map((m) => (
          <Row key={m} metric={m} entry={form[m]} onChange={(entry) => setForm({ ...form, [m]: entry })} />
        ))}
      </FieldGroup>
      <ErrorAlert error={save.error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          <Trans>Cancel</Trans>
        </Button>
        <Button type="submit" disabled={!valid || save.isPending}>
          {save.isPending && <Spinner data-icon="inline-start" />}
          <Trans>Save targets</Trans>
        </Button>
      </DialogFooter>
    </form>
  )
}

export function TargetsDialog({ product, onClose }: { product: string; onClose: () => void }) {
  const list = useTargetList()
  return (
    <PanelDialog
      title={<Trans>Report targets</Trans>}
      description={
        <Trans>Reports and the overview compare each figure with its target. Leave a figure empty to set none.</Trans>
      }
      onClose={onClose}
      className="sm:max-w-lg"
    >
      {list.error ? (
        <ErrorAlert error={list.error} />
      ) : list.data ? (
        <Editor items={list.data} start={product} onClose={onClose} />
      ) : (
        <Skeleton className="h-72 w-full" />
      )}
    </PanelDialog>
  )
}
