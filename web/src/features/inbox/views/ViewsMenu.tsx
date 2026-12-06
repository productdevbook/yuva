import { Trans } from "@lingui/react/macro"
import { lazy, Suspense, useState } from "react"
import { useNavigate } from "react-router"

import { toast, useConfirm } from "@/components/common"
import { SHORTCUTS } from "@/components/common/shortcuts"
import { useErrorText } from "@/components/common/text"
import type { InboxAddress } from "@/features/inbox/address"
import { toViewFilters } from "@/features/inbox/views/filters"
import { canEditView, useViewMutations, useViews } from "@/features/inbox/views/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { SavedView } from "@/lib/api"
import { useSession } from "@/lib/session"

const ViewDialog = lazy(() => import("@/features/inbox/views/ViewDialog").then((m) => ({ default: m.ViewDialog })))

export function useViewsMenu(address: InboxAddress) {
  const errorText = useErrorText()
  const { membership, canManage } = useSession()
  const navigate = useNavigate()
  const current = address.saved?.view
  const views = (useViews().data ?? []).toSorted((a, b) => a.position - b.position)
  const { update, remove } = useViewMutations()
  const [dialog, setDialog] = useState<"new" | "edit" | null>(null)
  const [confirm, confirmDialog] = useConfirm()
  const editable = !!current && canEditView(current, membership.member_id, canManage)
  const saved = toViewFilters(address.filters)
  const show = (v: SavedView) => navigate(`/inbox?view=${v.id}`)
  useHotkeys({ [SHORTCUTS.saveView]: () => setDialog("new") })
  const dialogs = (
    <>
      <Suspense fallback={null}>
        {" "}
        {dialog && (
          <ViewDialog
            view={dialog === "edit" ? current : undefined}
            filters={saved}
            onClose={() => setDialog(null)}
            onDone={(v) => {
              setDialog(null)
              show(v)
            }}
          />
        )}
      </Suspense>{" "}
      {confirmDialog}
    </>
  )
  return {
    list: views,
    current,
    editable,
    dialogs,
    add: () => setDialog("new"),
    edit: () => setDialog("edit"),
    update: () =>
      current &&
      update.mutate(
        { id: current.id, body: { filters: saved } },
        { onSuccess: show, onError: (e) => toast(errorText(e)) }
      ),
    remove: () => {
      if (!current) return
      const name = current.name
      confirm({
        title: <Trans>Delete the view {name}?</Trans>,
        description: <Trans>The conversations stay where they are. Only the saved view goes.</Trans>,
        confirm: <Trans>Delete</Trans>,
        run: () =>
          remove.mutate(current.id, {
            onSuccess: () => navigate("/inbox"),
            onError: (e) => toast(errorText(e)),
          }),
      })
    },
  }
}

export type ViewsMenu = ReturnType<typeof useViewsMenu>
