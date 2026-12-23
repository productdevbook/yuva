import { Trans, useLingui } from "@lingui/react/macro"
import { GitMergeIcon, Trash2Icon } from "lucide-react"
import { Suspense, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ListBulk } from "@/components/List"
import { Button } from "@/components/ui/button"
import { mergeLink } from "@/features/contact/pairs"
import { MAX_EXPORT_IDS as max, useExportPeople } from "@/features/contact/peopleQueries"
import { useBlockContacts, useTagContacts } from "@/features/contact/queries"
import type { Selection } from "@/hooks/use-selection"
import type { Contact, ContactTag } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { lazy } from "@/lib/lazy"
import type { PageAction } from "@/lib/pageActions"
import { toast } from "@/lib/toast"

const DeletePeople = lazy(() => import("@/features/contact/DeletePeople").then((m) => ({ default: m.DeletePeople })))
const TagsDialog = lazy(() => import("@/features/contact/TagsDialog").then((m) => ({ default: m.TagsDialog })))

export function usePeopleBulk(people: Contact[], selection: Selection) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const block = useBlockContacts()
  const exporting = useExportPeople()
  const chosen = people.filter((c) => selection.has(c.id))
  const blocking = chosen.some((c) => !c.blocked)
  const tagging = useTagContacts()
  const [picking, setPicking] = useState<"add" | "remove" | null>(null)
  const carried = [...new Set(chosen.flatMap((c) => c.tag_ids))]
  const tagAll = (tag: ContactTag) => {
    const on = picking === "add"
    setPicking(null)
    tagging.mutate(
      { ids: chosen.filter((c) => c.tag_ids.includes(tag.id) !== on).map((c) => c.id), tagId: tag.id, on },
      {
        onSuccess: ({ changed: done, failed: refused }) => {
          const failed = refused.length
          toast(t`${done} changed, ${failed} failed`)
          if (failed === 0) selection.stop()
        },
        onError: (e) => toast(errorText(e)),
      }
    )
  }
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
  const menu: PageAction[] =
    chosen.length === 0
      ? []
      : [
          {
            id: "people-bulk-block",
            label: blocking ? t`Block` : t`Unblock`,
            run: () => !block.isPending && toggleBlock(),
          },
          { id: "people-bulk-tag", label: t`Add tag`, run: () => !tagging.isPending && setPicking("add") },
          ...(carried.length > 0
            ? [{ id: "people-bulk-untag", label: t`Remove tag`, run: () => !tagging.isPending && setPicking("remove") }]
            : []),
          {
            id: "people-bulk-export",
            label: t`Export`,
            run: () =>
              chosen.length > max
                ? toast(t`Select at most ${max} people to export them`)
                : !exporting.isPending && exporting.mutate({ id: chosen.map((c) => c.id) }),
          },
        ]
  const dialogs = picking && (
    <Suspense fallback={null}>
      <TagsDialog
        title={picking === "add" ? t`Add tag` : t`Remove tag`}
        only={picking === "remove" ? carried : undefined}
        onPick={tagAll}
        onClose={() => setPicking(null)}
      />
    </Suspense>
  )
  return { menu, dialogs }
}

export function PeopleBulk({ people, selection }: { people: Contact[]; selection: Selection }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const chosen = people.filter((c) => selection.has(c.id))
  return (
    <ListBulk selection={selection}>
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
      <Suspense
        fallback={
          <Button variant="outline" size="sm" disabled>
            <Trash2Icon data-icon="inline-start" />
            <Trans>Delete</Trans>
          </Button>
        }
      >
        <DeletePeople people={people} selection={selection} />
      </Suspense>
    </ListBulk>
  )
}
