import { Trans, useLingui } from "@lingui/react/macro"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SheetPage } from "@/components/SheetPage"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useHelpRevisions } from "@/features/help/articleQueries"
import type { HelpArticleRevision } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { memberName, useMemberMap } from "@/lib/workspace"

export function Revisions({
  centerId,
  articleId,
  locale,
  restoring,
  error,
  onRestore,
  onClose,
}: {
  centerId: string
  articleId: string
  locale: string
  restoring: boolean
  error: unknown
  onRestore: (r: HelpArticleRevision) => void
  onClose: () => void
}) {
  const { t, i18n } = useLingui()
  const members = useMemberMap()
  const revisions = useHelpRevisions(centerId, articleId, locale, true)
  const kinds = { save: t`Saved`, publish: t`Published`, restore: t`Restored` }
  const author = (r: HelpArticleRevision) => {
    if (!r.author_member_id) return r.via || t`An API key`
    const m = members.get(r.author_member_id)
    return m ? memberName(m) : t`A former teammate`
  }
  return (
    <SheetPage title={<Trans>Revisions</Trans>} onClose={onClose}>
      <p className="text-sm text-muted-foreground">
        <Trans>Restoring a version replaces the draft. The published text stays until you publish.</Trans>
      </p>
      <ErrorAlert error={error ?? revisions.error} />
      {revisions.isPending ? (
        <RowSkeletons count={4} />
      ) : revisions.data?.length === 0 ? (
        <EmptyPage title={<Trans>No earlier versions yet.</Trans>} />
      ) : (
        <Accordion>
          {revisions.data?.map((r) => (
            <AccordionItem key={r.id} value={r.id}>
              <AccordionTrigger>
                <span className="flex min-w-0 flex-col gap-1 text-start">
                  <span className="flex items-center gap-2">
                    <span className="truncate">{r.title}</span>
                    <Badge variant="outline">{kinds[r.kind]}</Badge>
                  </span>
                  <span className="font-normal text-muted-foreground">
                    {author(r)} · {formatDateTime(r.created_at, i18n.locale)}
                  </span>
                </span>
              </AccordionTrigger>
              <AccordionContent className="flex flex-col gap-3">
                <div dir="auto" className="max-h-72 overflow-y-auto wrap-anywhere whitespace-pre-wrap">
                  {r.body || <Trans>Empty</Trans>}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start"
                  disabled={restoring}
                  onClick={() => onRestore(r)}
                >
                  <Trans>Restore this version</Trans>
                </Button>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </SheetPage>
  )
}
