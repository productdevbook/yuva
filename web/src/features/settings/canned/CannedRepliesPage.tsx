import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { PencilIcon, PlusIcon, QuoteIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"

import { ErrorLine, useConfirm } from "@/components/common"
import { useAuthorText } from "@/components/common/authorText"
import { EachBulkBar } from "@/components/common/EachBulk"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow, type RowCheck } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { Button } from "@/components/ui/button"
import { CannedReplyForm } from "@/features/settings/canned/CannedReplyForm"
import { useAuthorityCheck, useAutomationRules } from "@/features/settings/automation/queries"
import { GeneralHeader, Intro } from "@/features/settings/GeneralTabs"
import { SettingsList } from "@/components/common/SettingsGroup"
import { api, unwrap, type CannedReply } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSelection } from "@/hooks/use-selection"
import { useSession } from "@/lib/session"
import { useCannedReplies } from "@/lib/workspace"

function SavedBy({ r }: { r: CannedReply }) {
  const authorText = useAuthorText()
  const authority = useAuthorityCheck()
  const rules = useAutomationRules().data
  const who = authorText(r.saved_by)
  const blocked =
    !authority.botsMaySend &&
    !authority.isManager(r.saved_by) &&
    (rules ?? []).some((x) => x.actions.some((a) => a.type === "send_reply" && a.canned_reply_id === r.id))
  const warning = (
    <Trans>
      An automation rule sends this reply, but it will not go out until an owner or admin saves the text, or bots may
      send is turned on.
    </Trans>
  )
  return (
    <>
      <span data-testid="canned-saved-by">
        <Trans>Text last saved by {who}</Trans>
      </span>
      {blocked && (
        <span className="ms-2 inline-flex items-center gap-1 text-warn" data-testid="canned-rule-warning">
          <TriangleAlertIcon aria-hidden className="size-3.5 shrink-0" />
          {warning}
        </span>
      )}
    </>
  )
}

export function CannedRepliesPage() {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws, canManage } = useSession()
  const replies = useCannedReplies()
  const [editing, setEditing] = useState<CannedReply | "new" | null>(null)
  const [confirm, confirmDialog] = useConfirm()
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE("/v1/canned-replies/{cannedReplyId}", { params: { path: { cannedReplyId: id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.cannedReplies(ws) }),
  })
  const rows = replies.data ?? []
  const selection = useSelection(canManage ? rows.map((r) => r.id) : [])
  const check = (r: CannedReply): RowCheck => ({
    checked: selection.has(r.id),
    selecting: selection.selecting,
    name: r.title,
    onToggle: (range) => selection.toggle(r.id, range),
  })
  const add = canManage && (
    <Button size="bar" variant="ink" onClick={() => setEditing("new")} disabled={!!editing} data-testid="canned-new">
      <PlusIcon />
      <Trans>New saved reply</Trans>
    </Button>
  )
  return (
    <>
      <GeneralHeader current="canned-replies" plain />
      <Intro action={add}>
        <Trans>Type / and the shortcut in the composer to insert one.</Trans>
      </Intro>
      {editing && (
        <CannedReplyForm
          key={editing === "new" ? "new" : editing.id}
          reply={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {replies.isPending ? (
        <SettingsList>
          <ListSkeleton rows={3} />
        </SettingsList>
      ) : rows.length === 0 ? (
        <EmptyView
          icon={<QuoteIcon aria-hidden className="size-6 text-faint" />}
          title={<Trans>No saved replies yet</Trans>}
          text={<Trans>Save the answers you write often, then insert them in the composer with a shortcut.</Trans>}
          testId="canned-empty"
        />
      ) : (
        <>
          {canManage && <SelectAllRow selection={selection} total={rows.length} />}
          <SettingsList label={t`Saved replies`} testId="canned-list">
            {rows.map((r) => (
              <ListRow
                key={r.id}
                rowId={r.id}
                testId="canned-row"
                variant="two-line"
                check={canManage ? check(r) : undefined}
                sender={r.title}
                title={r.body}
                secondary={<SavedBy r={r} />}
                meta={<span className="font-mono">/{r.shortcut}</span>}
                action={
                  canManage && (
                    <>
                      <Button variant="plain" size="icon-bar" aria-label={t`Edit`} onClick={() => setEditing(r)}>
                        <PencilIcon />
                      </Button>
                      <Button
                        variant="plain"
                        size="icon-bar"
                        aria-label={t`Delete`}
                        onClick={() =>
                          confirm({
                            title: <Trans>Delete this saved reply?</Trans>,
                            confirm: <Trans>Delete</Trans>,
                            run: () => remove.mutate(r.id),
                          })
                        }
                      >
                        <Trash2Icon />
                      </Button>
                    </>
                  )
                }
              />
            ))}
          </SettingsList>
        </>
      )}
      <ErrorLine error={replies.error ?? remove.error} />
      {canManage && (
        <EachBulkBar
          selection={selection}
          name={(id) => rows.find((r) => r.id === id)?.title ?? id}
          placement="sticky"
          actions={[
            {
              key: "delete",
              label: <Trans>Delete</Trans>,
              title: t`Delete the selected saved replies`,
              icon: <Trash2Icon aria-hidden />,
              bad: true,
              deletes: true,
              confirm: { title: <Trans>Delete the selected saved replies?</Trans>, confirm: <Trans>Delete</Trans> },
              run: (id) =>
                unwrap(api.DELETE("/v1/canned-replies/{cannedReplyId}", { params: { path: { cannedReplyId: id } } })),
              after: () => void qc.invalidateQueries({ queryKey: keys.cannedReplies(ws) }),
            },
          ]}
        />
      )}
      {confirmDialog}
    </>
  )
}
