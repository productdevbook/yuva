import { Trans, useLingui } from "@lingui/react/macro"
import { BanIcon, DownloadIcon, GitMergeIcon, Trash2Icon } from "lucide-react"
import { Suspense } from "react"
import { useRouter } from "@hamur/adapter-react"

import { SelectionBar } from "@/components/SelectionBar"
import { Button } from "@/components/ui/button"
import { mergeLink } from "@/features/contact/pairs"
import { MAX_EXPORT_IDS as max, useExportPeople } from "@/features/contact/peopleQueries"
import { useBlockContacts } from "@/features/contact/queries"
import type { Selection } from "@/hooks/use-selection"
import type { Contact } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { lazy } from "@/lib/lazy"
import { toast } from "@/lib/toast"

const DeletePeople = lazy(() => import("@/features/contact/DeletePeople").then((m) => ({ default: m.DeletePeople })))

export function PeopleBulk({ people, selection }: { people: Contact[]; selection: Selection }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const errorText = useErrorText()
  const block = useBlockContacts()
  const exporting = useExportPeople()
  const chosen = people.filter((c) => selection.has(c.id))
  const blocking = chosen.some((c) => !c.blocked)
  const toggleBlock = () =>
    block.mutate(
      { ids: chosen.filter((c) => c.blocked !== blocking).map((c) => c.id), blocked: blocking },
      {
        onSuccess: ({ done, failed }) => {
          toast(
            failed > 0 ? t`${done} changed, ${failed} failed` : blocking ? t`${done} blocked` : t`${done} unblocked`
          )
          if (failed === 0) selection.stop()
        },
        onError: (e) => toast(errorText(e)),
      }
    )
  return (
    <SelectionBar selection={selection}>
      <Button
        variant="outline"
        size="sm"
        disabled={chosen.length !== 2}
        title={chosen.length !== 2 ? t`Select exactly two people to merge them` : undefined}
        onClick={() => void navigate(mergeLink(chosen[0], chosen[1]))}
      >
        <GitMergeIcon data-icon="inline-start" />
        <Trans>Merge</Trans>
      </Button>
      <Button variant="outline" size="sm" disabled={chosen.length === 0 || block.isPending} onClick={toggleBlock}>
        <BanIcon data-icon="inline-start" />
        {blocking ? <Trans>Block</Trans> : <Trans>Unblock</Trans>}
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={chosen.length === 0 || chosen.length > max || exporting.isPending}
        onClick={() => exporting.mutate({ id: chosen.map((c) => c.id) })}
      >
        <DownloadIcon data-icon="inline-start" />
        <Trans>Export</Trans>
      </Button>
      {chosen.length > max && (
        <span className="text-sm text-muted-foreground">
          <Trans>Select at most {max} people to export them</Trans>
        </span>
      )}
      <Suspense
        fallback={
          <Button variant="outline" size="sm" className="text-destructive" disabled>
            <Trash2Icon data-icon="inline-start" />
            <Trans>Delete…</Trans>
          </Button>
        }
      >
        <DeletePeople people={people} selection={selection} />
      </Suspense>
    </SelectionBar>
  )
}
