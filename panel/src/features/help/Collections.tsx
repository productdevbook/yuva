import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core"
import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon, FoldersIcon, GripVerticalIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { ListFrame } from "@/components/List"
import { MenuButton } from "@/components/MenuButton"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { useCollectionMutations, useHelpCollections } from "@/features/help/centerQueries"
import { CollectionForm } from "@/features/help/CollectionForm"
import { ICON_COMPONENTS } from "@/features/help/icons"
import { dropMoves, siblings, stepMoves, type Moves } from "@/features/help/order"
import { collectionName } from "@/features/help/text"
import { useGo } from "@/features/public/useGo"
import type { HelpCenter, HelpCollection } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useLanguageName } from "@/lib/format"
import { cn } from "@/lib/utils"

export type CollectionDraft = { edit?: HelpCollection; parentId?: string }

function Row({
  center,
  c,
  nested,
  first,
  last,
  onForm,
  onMove,
  onDelete,
}: {
  center: HelpCenter
  c: HelpCollection
  nested: boolean
  first: boolean
  last: boolean
  onForm: (draft: CollectionDraft) => void
  onMove: (dir: -1 | 1) => void
  onDelete: () => void
}) {
  const { t, i18n } = useLingui()
  const { at } = useGo()
  const language = useLanguageName()
  const { setNodeRef: setDrag, listeners, attributes, isDragging } = useDraggable({ id: c.id })
  const { setNodeRef: setDrop, isOver } = useDroppable({ id: c.id })
  const Icon = c.icon ? ICON_COMPONENTS[c.icon] : FoldersIcon
  const name = collectionName(c, i18n.locale, center.default_locale)
  const missing = center.locales.filter((l) => !c.translations[l]).map((l) => language(l))
  const count = new Intl.NumberFormat(i18n.locale).format(c.article_count)
  return (
    <Item
      ref={setDrop}
      role="listitem"
      size="sm"
      className={cn("relative rounded-none px-4", nested && "ps-12", isOver && "bg-muted", isDragging && "opacity-50")}
    >
      <ItemMedia>
        <IconButton
          ref={setDrag}
          label={t`Move ${name}. Drag, or press Alt with the arrow keys.`}
          className="relative z-1 cursor-grab touch-none"
          {...attributes}
          {...listeners}
          onKeyDown={(e) => {
            if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return
            e.preventDefault()
            onMove(e.key === "ArrowUp" ? -1 : 1)
          }}
        >
          <GripVerticalIcon />
        </IconButton>
      </ItemMedia>
      <ItemMedia>
        <Icon className="size-4 text-muted-foreground" />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>
          <Link to={at("/knowledge", { collection: c.id })} className="after:absolute after:inset-0">
            {name}
          </Link>
          {missing.length > 0 && (
            <Badge variant="outline" title={missing.join(", ")}>
              <Trans>Not named in every language</Trans>
            </Badge>
          )}
        </ItemTitle>
      </ItemContent>
      <ItemActions className="relative z-1">
        <span className="text-sm text-muted-foreground tabular-nums" title={t`Articles in this collection`}>
          {count}
        </span>
        <MenuButton
          align="end"
          button={
            <Button variant="ghost" size="icon-sm" aria-label={t`More for ${name}`}>
              <EllipsisIcon />
            </Button>
          }
        >
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => onForm({ edit: c })}>
              <Trans>Edit</Trans>
            </DropdownMenuItem>
            {!nested && (
              <DropdownMenuItem onClick={() => onForm({ parentId: c.id })}>
                <Trans>Add a sub-collection</Trans>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem disabled={first} onClick={() => onMove(-1)}>
              <Trans>Move up</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={last} onClick={() => onMove(1)}>
              <Trans>Move down</Trans>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trans>Delete</Trans>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </MenuButton>
      </ItemActions>
    </Item>
  )
}

export function Collections({
  center,
  creating,
  onCreate,
  onClose,
}: {
  center: HelpCenter
  creating: boolean
  onCreate: () => void
  onClose: () => void
}) {
  const { t, i18n } = useLingui()
  const query = useHelpCollections(center.id)
  const m = useCollectionMutations(center.id)
  const [confirm, dialog] = useConfirm()
  const [draft, setDraft] = useState<CollectionDraft | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const all = query.data ?? []
  const reorder = (moves: Moves) => moves.length > 0 && m.reorder.mutate(moves)
  const row = (c: HelpCollection, i: number, group: HelpCollection[]) => (
    <Row
      key={c.id}
      center={center}
      c={c}
      nested={!!c.parent_id}
      first={i === 0}
      last={i === group.length - 1}
      onForm={setDraft}
      onMove={(dir) => reorder(stepMoves(all, c, dir))}
      onDelete={() => {
        const name = collectionName(c, i18n.locale, center.default_locale)
        confirm({
          title: <Trans>Delete {name}?</Trans>,
          description: (
            <Trans>Its articles stay, with no collection. Its sub-collections become top-level collections.</Trans>
          ),
          confirm: <Trans>Delete collection</Trans>,
          run: () => m.remove.mutate(c.id),
        })
      }}
    />
  )
  const form = draft ?? (creating ? {} : null)
  return (
    <>
      <ErrorAlert error={query.error ?? m.reorder.error ?? m.remove.error} />
      {query.isPending ? (
        <RowSkeletons />
      ) : all.length === 0 ? (
        <EmptyPage
          icon={<FoldersIcon />}
          title={<Trans>No collections yet</Trans>}
          text={<Trans>Collections group articles so visitors can browse. Articles can stay without one.</Trans>}
          action={
            <Button onClick={onCreate}>
              <Trans>New collection</Trans>
            </Button>
          }
        />
      ) : (
        <DndContext
          sensors={sensors}
          onDragEnd={({ active, over }) => over && reorder(dropMoves(all, String(active.id), String(over.id)))}
        >
          <ListFrame>
            <ItemGroup aria-label={t`Collections`} className="gap-0 divide-y">
              {siblings(all, undefined).flatMap((top, i, tops) => [
                row(top, i, tops),
                ...siblings(all, top.id).map((sub, j, subs) => row(sub, j, subs)),
              ])}
            </ItemGroup>
          </ListFrame>
        </DndContext>
      )}
      {form && (
        <CollectionForm
          center={center}
          all={all}
          {...form}
          onClose={() => {
            setDraft(null)
            onClose()
          }}
        />
      )}
      {dialog}
    </>
  )
}
