import { Trans } from "@lingui/react/macro"
import { Suspense, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import type { InboxAddress } from "@/features/inbox/address"
import { toViewFilters } from "@/features/inbox/views/filters"
import { canEditView, useViewMutations, useViews } from "@/features/inbox/views/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"

const ViewDialog = lazy(() => import("@/features/inbox/views/ViewDialog").then((m) => ({ default: m.ViewDialog })))

export function useViewActions(address: InboxAddress) {
  const errorText = useErrorText()
  const { membership, canManage } = useSession()
  const { navigate } = useRouter()
  const current = address.saved?.view
  const views = (useViews().data ?? []).toSorted((a, b) => a.position - b.position)
  const { remove } = useViewMutations()
  const [dialog, setDialog] = useState<"new" | "edit" | null>(null)
  const [confirm, confirmDialog] = useConfirm()
  const add = address.filters.ai_state ? undefined : () => setDialog("new")
  useHotkeys(add ? { [SHORTCUTS.saveView]: add } : {})
  return {
    list: views,
    editable: !!current && canEditView(current, membership.member_id, canManage),
    add,
    edit: () => setDialog("edit"),
    remove: () => {
      if (!current) return
      const name = current.name
      confirm({
        title: <Trans>Delete the view {name}?</Trans>,
        description: <Trans>The conversations stay where they are. Only the saved view goes.</Trans>,
        confirm: <Trans>Delete</Trans>,
        run: () =>
          remove.mutate(current.id, {
            onSuccess: () => void navigate(address.href({ view: undefined })),
            onError: (e) => toast(errorText(e)),
          }),
      })
    },
    dialogs: (
      <>
        <Suspense fallback={null}>
          {dialog && (
            <ViewDialog
              view={dialog === "edit" ? current : undefined}
              filters={toViewFilters(address.filters)}
              onClose={() => setDialog(null)}
              onDone={(v) => {
                setDialog(null)
                void navigate(address.href({ ...address.cleared, view: v.id }))
              }}
            />
          )}
        </Suspense>
        {confirmDialog}
      </>
    ),
  }
}

export type ViewActions = ReturnType<typeof useViewActions>
