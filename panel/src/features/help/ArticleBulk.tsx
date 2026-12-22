import { Trans, useLingui } from "@lingui/react/macro"
import { FolderInputIcon, Trash2Icon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { ListBulk } from "@/components/List"
import { Button } from "@/components/ui/button"
import { DropdownMenuGroup, DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { useBulkArticles } from "@/features/help/articleQueries"
import { articleTitle, collectionName } from "@/features/help/text"
import type { useBulkRun } from "@/features/public/useBulkRun"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Selection } from "@/hooks/use-selection"
import type { BulkResult, HelpArticleBulkChange, HelpArticleSummary, HelpCenter, HelpCollection } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"

export function ArticleBulk({
  center,
  items,
  collections,
  selection,
  run,
}: {
  center: HelpCenter
  items: HelpArticleSummary[]
  collections: HelpCollection[]
  selection: Selection
  run: ReturnType<typeof useBulkRun>
}) {
  const { t, i18n } = useLingui()
  const bulk = useBulkArticles(center.id)
  const [confirm, dialog] = useConfirm()
  const locale = center.default_locale
  const n = selection.count
  useHotkeys({ Escape: selection.stop })
  const byId = new Map(items.map((a) => [a.id, a]))
  const live = (id: string) =>
    (byId.get(id)?.translations.find((x) => x.locale === locale)?.state ?? "draft") !== "draft"
  const send = (
    body: Omit<HelpArticleBulkChange, "ids">,
    text: string,
    undo?: (r: BulkResult) => (() => unknown) | undefined
  ) =>
    bulk.mutate(
      { ids: selection.chosen, ...body },
      { onSuccess: (r) => run.done(r, text, undo?.(r)), onError: run.fail }
    )
  const back = (ids: string[], action: "publish" | "unpublish", text: string) =>
    ids.length === 0
      ? undefined
      : () => bulk.mutate({ ids, action, locale }, { onSuccess: (r) => run.done(r, text), onError: run.fail })
  const move = (collectionId: string | null) =>
    send({ action: "move", collection_id: collectionId }, t`Moved`, (r) => async () => {
      const groups = new Map<string | null, string[]>()
      for (const id of r.succeeded) {
        const from = byId.get(id)?.collection_id ?? null
        groups.set(from, [...(groups.get(from) ?? []), id])
      }
      const merged: BulkResult = { succeeded: [], failed: [] }
      try {
        for (const [from, ids] of groups) {
          const part = await bulk.mutateAsync({ ids, action: "move", collection_id: from })
          merged.succeeded.push(...part.succeeded)
          merged.failed.push(...part.failed)
        }
        run.done(merged, t`Moved back`)
      } catch (err) {
        run.fail(err)
      }
    })
  return (
    <ListBulk selection={selection}>
      {center.can_publish && (
        <>
          <Button
            variant="outline"
            size="sm"
            disabled={bulk.isPending}
            onClick={() =>
              send({ action: "publish", locale }, t`Published`, (r) =>
                back(
                  r.succeeded.filter((id) => !live(id)),
                  "unpublish",
                  t`Unpublished`
                )
              )
            }
          >
            <Trans>Publish</Trans>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={bulk.isPending}
            onClick={() =>
              confirm({
                title: <Trans>Unpublish the selected translations?</Trans>,
                description: (
                  <Trans>The pages stop working for visitors. The drafts stay, and you can publish them again.</Trans>
                ),
                confirm: <Trans>Unpublish</Trans>,
                run: () =>
                  send({ action: "unpublish", locale }, t`Unpublished`, (r) =>
                    back(r.succeeded.filter(live), "publish", t`Published`)
                  ),
              })
            }
          >
            <Trans>Unpublish</Trans>
          </Button>
        </>
      )}
      <MenuButton
        button={
          <Button variant="outline" size="sm" disabled={bulk.isPending}>
            <FolderInputIcon data-icon="inline-start" />
            <Trans>Move to collection</Trans>
          </Button>
        }
      >
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => move(null)}>
            <Trans>No collection</Trans>
          </DropdownMenuItem>
          {collections.map((c) => (
            <DropdownMenuItem key={c.id} onClick={() => move(c.id)}>
              {collectionName(c, i18n.locale, locale)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </MenuButton>
      <Button
        variant="destructive"
        size="sm"
        disabled={bulk.isPending}
        onClick={() =>
          confirm({
            title: <Trans>Delete the selected articles ({n})?</Trans>,
            description: <Trans>Every translation, its revisions and its counters are deleted.</Trans>,
            confirm: <Trans>Delete</Trans>,
            run: () => send({ action: "delete" }, t`Deleted`),
          })
        }
      >
        <Trash2Icon data-icon="inline-start" />
        <Trans>Delete</Trans>
      </Button>
      {dialog}
    </ListBulk>
  )
}

export const nameArticle =
  (items: HelpArticleSummary[], ...prefer: string[]) =>
  (id: string) => {
    const a = items.find((x) => x.id === id)
    return a && articleTitle(a, ...prefer)
  }
