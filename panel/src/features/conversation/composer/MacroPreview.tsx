import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useStepText } from "@/features/conversation/composer/MacroChips"
import { macroSteps, type MacroPick } from "@/features/conversation/macros"
import { api, unwrap, type Macro, type MacroPreview as Preview } from "@/lib/api"
import { useSession } from "@/lib/session"

export function MacroPreview({
  macro,
  conversationId,
  onApply,
  onClose,
}: {
  macro: Macro
  conversationId: string
  onApply: (preview: Preview) => void
  onClose: () => void
}) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const stepText = useStepText()
  const preview = useQuery({
    queryKey: ["ws", ws, "macro-preview", macro.id, conversationId],
    queryFn: () =>
      unwrap(
        api.POST("/v1/macros/{macroId}/preview", {
          params: { path: { macroId: macro.id } },
          body: { conversation_id: conversationId },
        })
      ),
    gcTime: 0,
  })
  const p = preview.data
  const pick: MacroPick = { macro, dropped: p?.skipped ?? [] }
  const steps = p?.changes ? macroSteps(macro).filter((s) => !pick.dropped.includes(s.key)) : []
  const { name } = macro
  return (
    <PanelDialog
      title={t`Apply ${name}`}
      description={
        <Trans>Check what it writes and changes in this conversation. Nothing is sent until you send.</Trans>
      }
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (p) onApply(p)
        }}
      >
        {preview.isPending ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : p ? (
          <>
            {p.body && (
              <section className="flex flex-col gap-1.5">
                <h3 className="text-sm font-medium">
                  <Trans>Reply text</Trans>
                </h3>
                <p
                  dir="auto"
                  className="max-h-60 overflow-y-auto rounded-md border bg-band px-3 py-2 text-sm whitespace-pre-wrap"
                >
                  {p.body}
                </p>
              </section>
            )}
            {macro.files.length > 0 && (
              <section className="flex flex-col gap-1.5">
                <h3 className="text-sm font-medium">
                  <Trans>Attachments</Trans>
                </h3>
                <ul className="flex flex-col gap-1 text-sm">
                  {macro.files.map((f) => (
                    <li key={f.id} className="truncate" dir="auto">
                      {f.filename}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="flex flex-col gap-1.5">
              <h3 className="text-sm font-medium">
                <Trans>Changes when you send</Trans>
              </h3>
              {steps.length > 0 ? (
                <ul className="flex flex-col gap-1 text-sm">
                  {steps.map((s) => (
                    <li key={s.key} className="flex items-center gap-2">
                      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-muted-foreground" />
                      {stepText(pick, s)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  <Trans>Nothing in the conversation changes.</Trans>
                </p>
              )}
              {p.skipped.includes("assignee") && (
                <p className="text-sm text-muted-foreground">
                  <Trans>The assignee is left out: they cannot work in this inbox.</Trans>
                </p>
              )}
            </section>
          </>
        ) : null}
        <ErrorAlert error={preview.error} onRetry={() => void preview.refetch()} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            <Trans>Cancel</Trans>
          </Button>
          <Button type="submit" disabled={!p} autoFocus>
            <Trans>Apply</Trans>
          </Button>
        </DialogFooter>
      </form>
    </PanelDialog>
  )
}
