import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useFilterText } from "@/features/analytics/Filters"
import { useDeleteSegment, useSaveSegment, useSegments } from "@/features/analytics/queries"
import { sameFilters, useView } from "@/features/analytics/state"
import { ApiError, type AnalyticsSegment } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function SegmentDialog({
  propertyId,
  segment,
  onClose,
}: {
  propertyId: string
  segment?: AnalyticsSegment
  onClose: () => void
}) {
  const { t } = useLingui()
  const { view, setSegment } = useView()
  const label = useFilterText()
  const save = useSaveSegment(propertyId)
  const [name, setName] = useState(segment?.name ?? "")
  const taken = save.error instanceof ApiError && save.error.code === "segment_taken"
  return (
    <PanelDialog
      title={segment ? <Trans>Rename segment</Trans> : <Trans>Save these filters as a segment</Trans>}
      description={segment ? undefined : view.filters.map(label).join(", ")}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate(
            segment ? { segmentId: segment.id, name: name.trim() } : { name: name.trim(), filters: view.filters },
            {
              onSuccess: (s) => {
                if (!segment) setSegment(s.id, s.filters)
                onClose()
              },
            }
          )
        }}
      >
        <Field data-invalid={taken || undefined}>
          <FieldLabel htmlFor="segment-name">
            <Trans>Name</Trans>
          </FieldLabel>
          <Input
            id="segment-name"
            autoFocus
            maxLength={100}
            value={name}
            aria-invalid={taken || undefined}
            placeholder={t`Paying customers from Germany`}
            onChange={(e) => setName(e.target.value)}
          />
          {taken ? (
            <FieldError>
              <Trans>This property already has a segment with this name.</Trans>
            </FieldError>
          ) : (
            !segment && (
              <FieldDescription>
                <Trans>Everyone who sees this property can pick it. You, owners and admins can change it.</Trans>
              </FieldDescription>
            )
          )}
        </Field>
        {!taken && <ErrorAlert error={save.error} />}
        <SubmitRow submit={<Trans>Save</Trans>} busy={save.isPending} ready={!!name.trim()} onCancel={onClose} />
      </form>
    </PanelDialog>
  )
}

export function useSegmentMenu(propertyId: string) {
  const { canManage, membership } = useSession()
  const errorText = useErrorText()
  const { view, setSegment } = useView()
  const items = useSegments(propertyId).data ?? []
  const save = useSaveSegment(propertyId)
  const remove = useDeleteSegment(propertyId)
  const [confirm, confirmDialog] = useConfirm()
  const [dialog, setDialog] = useState<"new" | "rename" | null>(null)
  const current = items.find((s) => s.id === view.segment)
  const mine = (s: AnalyticsSegment) => canManage || s.created_by === membership.member_id
  const editable = !!current && mine(current)
  const changed = !!current && !sameFilters(current.filters, view.filters)
  const deletable = items.filter(mine)
  const failed = { onError: (e: unknown) => toast(errorText(e)) }
  const show = items.length > 0 || view.filters.length > 0
  const menu = show && (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        {current ? <Trans>Segment: {current.name}</Trans> : <Trans>Segments</Trans>}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-64">
        {items.length > 0 && (
          <>
            <DropdownMenuRadioGroup
              value={view.segment ?? ""}
              onValueChange={(v) => {
                const s = items.find((x) => x.id === v)
                setSegment(s?.id, s?.filters ?? [])
              }}
            >
              <DropdownMenuRadioItem value="">
                <Trans>No segment</Trans>
              </DropdownMenuRadioItem>
              {items.map((s) => (
                <DropdownMenuRadioItem key={s.id} value={s.id}>
                  {s.name}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuGroup>
          {editable && changed && view.filters.length > 0 && (
            <DropdownMenuItem onClick={() => save.mutate({ segmentId: current.id, filters: view.filters }, failed)}>
              <Trans>Save the changes to “{current.name}”</Trans>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem disabled={view.filters.length === 0} onClick={() => setDialog("new")}>
            <Trans>Save the filters as a new segment…</Trans>
          </DropdownMenuItem>
          {editable && (
            <DropdownMenuItem onClick={() => setDialog("rename")}>
              <Trans>Rename “{current.name}”…</Trans>
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
        {deletable.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Trans>Delete a segment</Trans>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-64">
                {deletable.map((s) => (
                  <DropdownMenuItem
                    key={s.id}
                    variant="destructive"
                    onClick={() =>
                      confirm({
                        title: <Trans>Delete the segment “{s.name}”?</Trans>,
                        description: <Trans>It is gone for everyone who uses it. The numbers stay.</Trans>,
                        confirm: <Trans>Delete segment</Trans>,
                        run: () =>
                          remove.mutate(s.id, {
                            onSuccess: () => {
                              if (s.id === view.segment) setSegment(undefined, view.filters)
                            },
                            ...failed,
                          }),
                      })
                    }
                  >
                    {s.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </>
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
  const dialogs = (
    <>
      {dialog && (
        <SegmentDialog
          propertyId={propertyId}
          segment={dialog === "rename" ? current : undefined}
          onClose={() => setDialog(null)}
        />
      )}
      {confirmDialog}
    </>
  )
  return { menu, dialogs, active: !!current }
}
