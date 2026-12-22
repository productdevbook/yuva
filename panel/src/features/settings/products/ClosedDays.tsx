import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"

import { OwnersChange } from "@/components/FactsCard"
import { CheckLine, EditorRow, Optional, RowButton } from "@/components/SettingsBlocks"
import { Card, CardRow, SearchRows } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { FieldDescription, FieldError } from "@/components/ui/field"
import { TextField } from "@/features/settings/inputs"
import {
  closureDays,
  closureDraft,
  closureProblem,
  closureRows,
  MAX_CLOSURES,
  type ClosureProblem,
} from "@/features/settings/products/closures"
import { useSaveInbox } from "@/features/settings/products/inboxQueries"
import { apiError } from "@/features/settings/rules/ruleError"
import type { BusinessHoursClosure, Inbox } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"

function useLimitText() {
  const { t } = useLingui()
  return t`At most 100 closed days or ranges. Public holidays are not filled in for you.`
}

function Problem({ problem }: { problem: ClosureProblem }) {
  switch (problem) {
    case "empty":
      return <Trans>Pick the first and the last day.</Trans>
    case "backwards":
      return <Trans>The last day is before the first day.</Trans>
    case "long":
      return <Trans>At most 366 days at once.</Trans>
    case "yearlyLong":
      return <Trans>At most 31 days when they repeat every year.</Trans>
  }
}

function useClosureTitle() {
  const { i18n } = useLingui()
  return (c: BusinessHoursClosure) => c.name || closureDays(c, i18n.locale)
}

export function ClosureEditor({
  inbox,
  zoneName,
  at,
  onClose,
}: {
  inbox: Inbox
  zoneName: string
  at?: number
  onClose: () => void
}) {
  const title = useClosureTitle()
  const limit = useLimitText()
  const save = useSaveInbox(inbox)
  const [confirm, dialog] = useConfirm()
  const list = inbox.business_hours.closures ?? []
  const saved = at === undefined ? undefined : list[at]
  const base = closureDraft(saved)
  const [d, setD] = useState(base)
  const [touched, setTouched] = useState(false)
  const id = `closure-${at ?? "new"}`
  const next = { ...d, name: d.name.trim() }
  const changed = JSON.stringify(next) !== JSON.stringify(base)
  const problem = closureProblem(d)
  const shown = touched ? problem : undefined
  const refused = apiError(save.error)
  const store = (closures: BusinessHoursClosure[]) =>
    save.mutate({ business_hours: { ...inbox.business_hours, closures } }, { onSuccess: onClose })
  const set = (change: Partial<typeof d>) => {
    if (save.isError) save.reset()
    setD({ ...d, ...change })
  }
  const date = {
    type: "date",
    "aria-invalid": !!shown || undefined,
    "aria-describedby": `${id}-days`,
    onBlur: () => setTouched(true),
  }
  const name = saved && title(saved)
  return (
    <EditorRow
      label={<span className="font-medium">{name ?? <Trans>Add closed days</Trans>}</span>}
      changed={changed}
      ready={changed && !problem}
      saving={save.isPending}
      error={typeof refused === "string" && refused.includes("more than 100 closures") ? limit : refused}
      submit={saved ? undefined : <Trans>Add</Trans>}
      onCancel={onClose}
      onSave={() => store(saved ? list.map((c, i) => (i === at ? next : c)) : [...list, next])}
      remove={
        saved && (
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="max-sm:h-10"
              disabled={save.isPending}
              onClick={() =>
                confirm({
                  title: <Trans>Delete {name}?</Trans>,
                  description: <Trans>This cannot be undone.</Trans>,
                  confirm: <Trans>Delete</Trans>,
                  run: () => store(list.filter((_, i) => i !== at)),
                })
              }
            >
              <Trans>Delete…</Trans>
            </Button>
            {dialog}
          </>
        )
      }
    >
      <div className="flex flex-col gap-2">
        <div className="grid gap-3 sm:max-w-md sm:grid-cols-2">
          <TextField
            {...date}
            id={`${id}-from`}
            label={<Trans>First day</Trans>}
            autoFocus
            value={d.from}
            onChange={(from) => set({ from, to: !d.to || d.to < from ? from : d.to })}
          />
          <TextField
            {...date}
            id={`${id}-to`}
            label={<Trans>Last day</Trans>}
            min={d.from}
            value={d.to}
            onChange={(to) => set({ to })}
          />
        </div>
        <div id={`${id}-days`}>
          {shown ? (
            <FieldError>
              <Problem problem={shown} />
            </FieldError>
          ) : (
            <FieldDescription>
              <Trans>Both days count in full, in the time zone {zoneName}.</Trans>
            </FieldDescription>
          )}
        </div>
      </div>
      <CheckLine
        id={`${id}-yearly`}
        title={<Trans>Every year</Trans>}
        checked={d.yearly}
        onChange={(yearly) => set({ yearly })}
      />
      <TextField
        id={`${id}-name`}
        label={
          <>
            <Trans>Name</Trans> <Optional />
          </>
        }
        hint={<Trans>Only your team sees it.</Trans>}
        maxLength={100}
        dir="auto"
        className="max-w-md"
        value={d.name}
        onChange={(name) => set({ name })}
      />
    </EditorRow>
  )
}

export function ClosedDays({ inbox, zoneName, locked }: { inbox: Inbox; zoneName: string; locked: boolean }) {
  const { t, i18n } = useLingui()
  const title = useClosureTitle()
  const limit = useLimitText()
  const [open, setOpen] = useState<string | null>(null)
  const rows = closureRows(inbox.business_hours.closures ?? [])
  const close = () => setOpen(null)
  return (
    <Card
      title={<Trans>Closed days</Trans>}
      text={
        <Trans>Closed all day whatever the office hours say, such as public holidays; reply time targets wait.</Trans>
      }
      rows={
        <div className="border-t">
          {rows.length === 0 && open !== "new" && (
            <CardRow className="text-muted-foreground">
              <Trans>No closed days</Trans>
            </CardRow>
          )}
          <SearchRows
            items={rows}
            text={({ closure }) => `${closure.name ?? ""} ${closureDays(closure, i18n.locale)}`}
            label={t`Search`}
          >
            {(found) =>
              found.length > 0 && (
                <div role="list" aria-label={t`Closed days`}>
                  {found.map(({ closure, at, key }) => {
                    const name = title(closure)
                    const days = closure.name && closureDays(closure, i18n.locale)
                    return (
                      <div key={key} role="listitem" className="border-t first:border-t-0 [&>form]:border-t-0">
                        {open === key ? (
                          <ClosureEditor inbox={inbox} zoneName={zoneName} at={at} onClose={close} />
                        ) : (
                          <CardRow
                            title={name}
                            text={
                              (days || closure.yearly) && (
                                <>
                                  {days}
                                  {days && closure.yearly && " · "}
                                  {closure.yearly && <Trans>Every year</Trans>}
                                </>
                              )
                            }
                            end={
                              !locked && (
                                <RowButton aria-label={t`Edit ${name}`} onClick={() => setOpen(key)}>
                                  <Trans>Edit</Trans>
                                </RowButton>
                              )
                            }
                          />
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            }
          </SearchRows>
          {!locked &&
            (open === "new" ? (
              <div className={rows.length === 0 ? "[&>form]:border-t-0" : undefined}>
                <ClosureEditor inbox={inbox} zoneName={zoneName} onClose={close} />
              </div>
            ) : (
              rows.length < MAX_CLOSURES && (
                <CardRow
                  className="border-t first:border-t"
                  icon={
                    <span className="grid size-6 place-items-center rounded-full border border-dashed text-muted-foreground">
                      <PlusIcon className="size-3.5" />
                    </span>
                  }
                >
                  <button
                    type="button"
                    className="self-start text-sm font-medium text-primary outline-none hover:underline focus-visible:underline max-sm:min-h-10"
                    onClick={() => setOpen("new")}
                  >
                    <Trans>Add closed days</Trans>
                  </button>
                </CardRow>
              )
            ))}
        </div>
      }
      foot={locked ? <OwnersChange /> : <p>{limit}</p>}
    />
  )
}
