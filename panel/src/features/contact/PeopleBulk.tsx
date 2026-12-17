import { Trans, useLingui } from "@lingui/react/macro"
import { BanIcon, DownloadIcon, GitMergeIcon, Trash2Icon } from "lucide-react"
import { Suspense } from "react"
import { useRouter } from "@hamur/adapter-react"

import { SelectionBar } from "@/components/SelectionBar"
import { Button } from "@/components/ui/button"
import { peopleCsv, saveCsv } from "@/features/contact/exportPeople"
import { mergeLink } from "@/features/contact/pairs"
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
  const exportChosen = () =>
    saveCsv(
      peopleCsv(chosen, [
        t`Name`,
        t`E-mail`,
        t`User id`,
        t`Products`,
        t`Plan`,
        t`Conversations`,
        t`Open`,
        t`Last seen`,
        t`First seen`,
      ]),
      "people.csv"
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
      <Button variant="outline" size="sm" disabled={chosen.length === 0} onClick={exportChosen}>
        <DownloadIcon data-icon="inline-start" />
        <Trans>Export</Trans>
      </Button>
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
