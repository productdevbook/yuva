import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SettingsPart } from "@/components/SettingsPart"
import { SubmitRow } from "@/components/SubmitRow"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useDeleteData, useDeleteProperty } from "@/features/analytics/queries"
import { todayIso } from "@/features/analytics/state"
import { ApiError, type AnalyticsProperty } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate } from "@/lib/format"

function DeletePropertyDialog({ p, onClose }: { p: AnalyticsProperty; onClose: () => void }) {
  const { replace } = useRouter()
  const remove = useDeleteProperty(p.id)
  const [typed, setTyped] = useState("")
  const mismatch = remove.error instanceof ApiError && remove.error.code === "confirmation_mismatch"
  return (
    <PanelDialog
      title={<Trans>Delete {p.name}?</Trans>}
      description={<Trans>Type the property’s name to delete it and all its data.</Trans>}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          remove.mutate(p.name, { onSuccess: () => replace("/analytics", { block: false }) })
        }}
      >
        <Field>
          <FieldLabel htmlFor="delete-name">
            <Trans>Property name</Trans>
          </FieldLabel>
          <Input
            id="delete-name"
            autoFocus
            autoComplete="off"
            value={typed}
            placeholder={p.name}
            onChange={(e) => setTyped(e.target.value)}
          />
          {mismatch && (
            <FieldError>
              <Trans>The name does not match. Type it exactly as shown.</Trans>
            </FieldError>
          )}
        </Field>
        {!mismatch && <ErrorAlert error={remove.error} />}
        <SubmitRow
          destructive
          submit={<Trans>Delete the property</Trans>}
          busy={remove.isPending}
          ready={typed === p.name}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}

export function DeleteData({ p }: { p: AnalyticsProperty }) {
  const { i18n } = useLingui()
  const remove = useDeleteData(p.id)
  const [confirm, dialog] = useConfirm()
  const [from, setFrom] = useState(todayIso())
  const [to, setTo] = useState(todayIso())
  const [removing, setRemoving] = useState(false)
  const valid = !!from && !!to && from <= to
  const day = (d: string) => formatDate(`${d}T12:00:00Z`, i18n.locale)
  const span = valid ? `${day(from)} – ${day(to)}` : ""
  return (
    <>
      <SettingsPart
        title={<Trans>Delete days</Trans>}
        text={<Trans>Days are in the property’s time zone. Their totals are counted again without them.</Trans>}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="del-from">
              <Trans context="date range">From</Trans>
            </FieldLabel>
            <Input id="del-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="del-to">
              <Trans context="date range">To</Trans>
            </FieldLabel>
            <Input id="del-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={!valid || remove.isPending}
            onClick={() =>
              confirm({
                title: <Trans>Delete the visits and events of {span}?</Trans>,
                description: <Trans>This cannot be undone.</Trans>,
                confirm: <Trans>Delete these days</Trans>,
                run: () => remove.mutate({ from, to }),
              })
            }
          >
            <Trans>Delete these days</Trans>
          </Button>
          <Button
            variant="outline"
            disabled={remove.isPending}
            onClick={() =>
              confirm({
                title: <Trans>Delete all data of {p.name}?</Trans>,
                description: (
                  <Trans>
                    Every visit, event and total is deleted. The property and its key stay, and counting goes on.
                  </Trans>
                ),
                confirm: <Trans>Delete all data</Trans>,
                run: () => remove.mutate({ all: true }),
              })
            }
          >
            <Trans>Delete all data</Trans>
          </Button>
        </div>
        {remove.isSuccess && (
          <p className="text-sm text-muted-foreground" role="status">
            <Trans>Deleting in the background. The numbers update when it is done.</Trans>
          </p>
        )}
        <ErrorAlert error={remove.error} />
      </SettingsPart>
      <SettingsPart
        title={<Trans>Delete the property</Trans>}
        text={
          <Trans>
            The key stops working at once, and all visits, events and totals are deleted. This cannot be undone.
          </Trans>
        }
      >
        <Button variant="destructive" className="self-start" onClick={() => setRemoving(true)}>
          <Trans>Delete the property</Trans>
        </Button>
      </SettingsPart>
      {removing && <DeletePropertyDialog p={p} onClose={() => setRemoving(false)} />}
      {dialog}
    </>
  )
}
