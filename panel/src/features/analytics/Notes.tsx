import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon } from "lucide-react"
import { useState } from "react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { DropdownMenuGroup, DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { useAlertText } from "@/features/analytics/alertText"
import { NoteDialog } from "@/features/analytics/NoteDialog"
import { useAlerts, useDeleteAnnotation } from "@/features/analytics/queries"
import type { AnalyticsAnnotation } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { formatDate } from "@/lib/format"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function useNoteText(propertyId: string, withAlerts: boolean) {
  const { t } = useLingui()
  const alertText = useAlertText()
  const alerts = useAlerts(propertyId, withAlerts).data?.pages.flatMap((p) => p.items) ?? []
  return (a: AnalyticsAnnotation) => {
    if (a.kind === "key_rotated") return t`A new key was made`
    if (a.kind === "goal_created") return t`Goal “${a.text}” was created`
    const alert = a.kind === "alert" ? alerts.find((x) => x.id === a.alert_id) : undefined
    if (!alert) return a.text
    const kind = alertText.kind[alert.kind]
    const found = alertText.sentence(alert)
    return t`${kind}: ${found}`
  }
}

export function Notes({ propertyId, items }: { propertyId: string; items: AnalyticsAnnotation[] }) {
  const { t, i18n } = useLingui()
  const { canManage, membership } = useSession()
  const errorText = useErrorText()
  const label = useNoteText(
    propertyId,
    items.some((a) => a.kind === "alert")
  )
  const remove = useDeleteAnnotation(propertyId)
  const [confirm, dialog] = useConfirm()
  const [editing, setEditing] = useState<AnalyticsAnnotation>()
  if (items.length === 0) return null
  const day = (d: string) => formatDate(`${d}T12:00:00Z`, i18n.locale)
  return (
    <>
      <ul aria-label={t`Notes`} className="flex flex-col text-sm">
        {items.map((a) => (
          <li key={a.id} className="flex min-h-8 items-center gap-3">
            <span className="shrink-0 text-muted-foreground tabular-nums">
              {a.ends_on === a.starts_on ? day(a.starts_on) : `${day(a.starts_on)} – ${day(a.ends_on)}`}
            </span>
            <span className="min-w-0 flex-1 truncate" dir="auto" title={label(a)}>
              {label(a)}
            </span>
            {a.kind === "note" && (canManage || a.created_by === membership.member_id) && (
              <MenuButton
                align="end"
                button={
                  <Button variant="ghost" size="icon-sm" aria-label={t`Change this note`}>
                    <EllipsisIcon />
                  </Button>
                }
              >
                <DropdownMenuGroup>
                  <DropdownMenuItem onClick={() => setEditing(a)}>
                    <Trans>Edit note</Trans>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() =>
                      confirm({
                        title: <Trans>Delete this note?</Trans>,
                        description: label(a),
                        confirm: <Trans>Delete note</Trans>,
                        run: () => remove.mutate(a.id, { onError: (e) => toast(errorText(e)) }),
                      })
                    }
                  >
                    <Trans>Delete note</Trans>
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </MenuButton>
            )}
          </li>
        ))}
      </ul>
      {editing && <NoteDialog propertyId={propertyId} note={editing} onClose={() => setEditing(undefined)} />}
      {dialog}
    </>
  )
}
